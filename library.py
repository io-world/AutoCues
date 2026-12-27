"""Everything that touches the rekordbox library: checks, backups, reading, writing.

Cues are identified by the letter djcues uses for them (A first beat, D drop...).
Which pad a cue goes on comes from config.json and only matters when writing.
"""
import hashlib
import logging
import math
import shutil
import tempfile
from contextlib import closing, contextmanager
from datetime import datetime
from pathlib import Path

import djcues.db
import numpy as np
import psutil
from construct import Int32ub
from djcues.constants import CUE_SYSTEM_BY_PAD, KIND_TO_PAD, PAD_TO_KIND
from djcues.strategy import CueStrategy
from djcues.writer import build_cue_rows, write_cues_for_track
from pyrekordbox import Rekordbox6Database
from pyrekordbox.anlz import structs
from sqlcipher3 import dbapi2 as sqlcipher

from arrange import arrange
from settings import CUES, OFF, PADS, Stop

log = logging.getLogger("autocues")
logging.getLogger("pyrekordbox").setLevel(logging.ERROR)  # hides "PVDI not supported"

# pyrekordbox rejects a song's whole analysis unless this field has the one value it
# knows. rekordbox also writes 0x02000002. Nothing here uses the field, so accept any.
next(field for field in structs.PQT2.subcons if field.name == "u1").subcon = Int32ub

BACKUPS = Path(__file__).resolve().parent / "Backups"
# rekordbox's 16 hot cue colors, by their number in its color table
COLORS = {1, 5, 9, 14, 18, 22, 26, 30, 32, 38, 42, 45, 49, 56, 60, 62}
POINTS_PER_SECOND = 150  # fixed by rekordbox for the detailed color waveform
ARRANGE_POINTS = 4000  # enough detail for finding sections and loops
FOLDER, SMART_PLAYLIST = 1, 4
# Names written to rekordbox where djcues' own differ from the app's
HOT_NAMES = {"Vocal / Buildup": "Buildup", "Special": "Second drop"}
MEMORY_NAMES = {"Special": "Second drop"}
LETTER_BY_LABEL = {slot.hot_cue_label: letter for letter, slot in CUE_SYSTEM_BY_PAD.items()}
LETTER_BY_LABEL |= {new: LETTER_BY_LABEL[old] for old, new in HOT_NAMES.items()}


# --- safety -----------------------------------------------------------------


def rekordbox_processes():
    """Names of running rekordbox programs, including the background agent."""
    names = {p.info["name"] or "" for p in psutil.process_iter(["name"])}
    return sorted(n for n in names if n.lower().startswith("rekordbox"))


def require_rekordbox_closed():
    if rekordbox_processes():
        raise Stop("rekordbox is open. Close it, wait a few seconds, then try again.")


def back_up():
    """Save a checked copy of the library in Backups. Old ones are never deleted.

    Uses the database's own backup function, so the copy is complete even if
    recent changes are still in master.db-wal.
    """

    def connect(path, key):
        con = sqlcipher.connect(str(path))
        con.execute(f"PRAGMA key = '{key}'")
        return con

    try:
        db = Rekordbox6Database()
        source, key, folder = db.engine.url.database, db.engine.url.password, db.db_directory
        db.close()
        stamp = datetime.now().strftime("%Y-%m-%d_%H-%M-%S")
        target, n = BACKUPS / stamp, 2
        while target.exists():
            target, n = BACKUPS / f"{stamp}_{n}", n + 1

        # Build and check the copy outside OneDrive, then move it in
        with tempfile.TemporaryDirectory() as tmp:
            copy = Path(tmp) / "master.db"
            with closing(connect(source, key)) as src, closing(connect(copy, key)) as dst:
                src.backup(dst)
                if dst.execute("PRAGMA quick_check").fetchone()[0] != "ok":
                    raise RuntimeError("the copy failed its integrity check")
            target.mkdir(parents=True)
            shutil.copy2(copy, target / "master.db")
            if (target / "master.db").stat().st_size != copy.stat().st_size:
                raise RuntimeError("the copy in Backups is incomplete")
        playlists = folder / "masterPlaylists6.xml"
        if playlists.exists():
            shutil.copy2(playlists, target / playlists.name)
    except Exception as e:
        raise Stop(f"The backup failed, so nothing else was done. ({e})") from e

    size = sum(f.stat().st_size for f in BACKUPS.rglob("*") if f.is_file())
    return {"name": target.name, "total_mb": round(size / 1e6)}


@contextmanager
def open_library():
    """Open the library for a moment. It is never left open between actions."""
    db = Rekordbox6Database()
    djcues.db._db = db  # djcues reads through this shared connection
    read, last = db.read_anlz_files, {}

    def read_once(content):
        # Opening a song asks for the same files several times, and reading them is slow
        if content.ID not in last:
            files = read(content)
            last.clear()
            last[content.ID] = files
        return last[content.ID]

    db.read_anlz_files = read_once
    try:
        yield db
    except BaseException:
        db.rollback()
        raise
    finally:
        djcues.db._db = None
        db.close()


# --- reading ----------------------------------------------------------------


class Playlist:
    """The tracks of one playlist, as they were when it was loaded."""

    def __init__(self):
        self.tracks = {}
        self.outlines = {}  # for arranging cues
        self.waveforms = {}  # full detail, for the page to draw
        self.files = {}
        self.skipped = []  # songs that couldn't be read

    def load(self, name, loop_bars):
        """Load a playlist. Returns the names of all playlists for the picker."""
        with open_library() as db:
            lists = [p for p in db.get_playlist() if p.Attribute not in (FOLDER, SMART_PLAYLIST)]
            names = sorted({p.Name for p in lists}, key=str.lower)
            matches = [p for p in lists if p.Name == name]
            tracks, outlines, waveforms, files, skipped = {}, {}, {}, {}, []
            problem = None
            if not matches:
                problem = f"There is no playlist named “{name}” in rekordbox. Choose one above."
            elif len(matches) > 1:
                problem = f"{len(matches)} playlists are named “{name}”. Rename the extras in rekordbox."
            else:
                for song in sorted(db.get_playlist_songs(PlaylistID=matches[0].ID), key=lambda s: s.TrackNo or 0):
                    content = song.Content
                    if content is None or content.ID in tracks:
                        continue
                    if not content.BPM:
                        skipped.append({"title": content.Title or "Untitled", "reason": "rekordbox has no BPM for it"})
                        continue
                    try:
                        points, detail = waveform(db, content)
                        length_ms = len(detail) / 4 / POINTS_PER_SECOND * 1000
                        tracks[content.ID] = describe(db, content, points, length_ms, loop_bars)
                    except Exception:  # one odd song shouldn't keep the rest from opening
                        log.exception("Couldn't read “%s” (%s)", content.Title, content.ID)
                        skipped.append({"title": content.Title or "Untitled", "reason": "see autocues.log"})
                        continue
                    outlines[content.ID] = points
                    waveforms[content.ID] = detail
                    files[content.ID] = Path(content.FolderPath or "")
        self.tracks, self.files = tracks, files
        self.outlines, self.waveforms, self.skipped = outlines, waveforms, skipped
        return names, problem


def describe(db, content, points, length_ms, loop_bars):
    track = djcues.db.load_track(content)
    # rekordbox's own length is in whole seconds, which would put the waveform out of step
    track.duration_ms = length_ms or track.duration_ms
    # The analysis can run on past the end of the waveform. djcues divides by zero on those parts.
    track.phrases = [p for p in track.phrases if p.position_ms < track.duration_ms]
    for phrase in track.phrases:
        phrase.duration_ms = min(phrase.duration_ms, track.duration_ms - phrase.position_ms)
    proposal = CueStrategy().propose(track) if track.phrases else None
    suggested = {}
    if proposal:
        for cue in proposal.hot_cues:
            letter = KIND_TO_PAD[cue.kind]
            suggested[letter] = {
                "ms": cue.position_ms,
                "sure": proposal.confidence[letter] > 0.5,
            }
    details = {
        "id": track.id,
        "title": track.title,
        "artist": track.artist,
        "bpm": track.bpm,
        "duration_ms": track.duration_ms,
        "first_beat_ms": track.beat_grid.first_beat_ms,
        "first_bar_ms": track.beat_grid.first_beat_ms
        - (first_beat_number(db, content) - 1) * 60_000 / track.bpm,
        "phrases": [
            {"label": p.label, "start_ms": p.position_ms, "end_ms": p.position_ms + p.duration_ms}
            for p in track.phrases
        ],
        **existing_cues(db, content.ID),
    }
    # djcues puts some cues on the same spot and leaves others out. Fix both.
    found = {letter: cue["ms"] for letter, cue in suggested.items()}
    details["suggested"] = {
        letter: {
            "ms": ms,
            "sure": letter in "BH" or (ms == found.get(letter) and suggested[letter]["sure"]),
        }
        for letter, ms in arrange(details, points, found, PADS, loop_bars).items()
    }
    return details


def existing_cues(db, track_id):
    """What is in the library now, and a version that changes when it does."""
    rows = sorted(db.get_cue(ContentID=track_id), key=lambda c: (c.Kind == 0, c.Kind, c.InMsec))
    hot = [
        {"pad": KIND_TO_PAD.get(c.Kind, "?"), "ms": c.InMsec, "label": c.Comment or "",
         "letter": LETTER_BY_LABEL.get(c.Comment), "color": c.ColorTableIndex}
        for c in rows if c.Kind
    ]
    state = repr([(c.ID, c.Kind, c.InMsec, c.OutMsec, c.Comment, c.ColorTableIndex) for c in rows])
    return {
        "existing": hot,
        "existing_memory": len(rows) - len(hot),
        "version": hashlib.sha1(state.encode()).hexdigest()[:12],
    }


def analysis_files(db, content):
    """rekordbox's analysis files, or none if the song hasn't been analyzed."""
    if not content.AnalysisDataPath:
        return {}
    try:
        return db.read_anlz_files(content)
    except OSError:
        return {}


def first_beat_number(db, content):
    """Which beat of the bar the grid starts on, 1 to 4. Not every song starts on 1."""
    for path, file in analysis_files(db, content).items():
        for tag in file.tags if path.suffix == ".DAT" else ():
            if tag.type == "PQTZ" and len(tag.get()[0]):
                return int(tag.get()[0][0])
    return 1


def waveform(db, content):
    """The color waveform twice: a short outline, and every point as 4 bytes.

    Each point is height (0 to 31), then red, green and blue.
    """
    for path, file in analysis_files(db, content).items():
        for tag in file.tags if path.suffix == ".EXT" else ():
            if tag.type == "PWV5":
                heights, colors = tag.get()
                return outline(heights, colors), pack(heights, colors)
    return [], b""


def pack(heights, colors):
    return np.column_stack([np.rint(heights * 31), colors]).astype(np.uint8).tobytes()


def outline(heights, colors):
    """The loudest point of each stretch, as [height 0 to 1, red, green, blue]."""
    step = max(1, len(heights) // ARRANGE_POINTS)
    peaks = [i + int(np.argmax(heights[i:i + step])) for i in range(0, len(heights), step)]
    return [[round(float(heights[i]), 3), *map(int, colors[i])] for i in peaks]


# --- writing ----------------------------------------------------------------


def write(playlist, choices, settings):
    """Replace the cues of the chosen tracks. All of them are written, or none."""
    require_rekordbox_closed()
    plans = [plan(playlist, choice, settings) for choice in choices]
    if not plans:
        raise Stop("No songs are applied.")
    backup = back_up()

    with open_library() as db:
        for track, hot, memory in plans:
            if existing_cues(db, track["id"])["version"] != track["version"]:
                raise Stop(
                    f"The cues on “{track['title']}” changed in rekordbox since you opened "
                    "this playlist. Nothing was written. Reload the playlist and check it again."
                )
            content = db.get_content(ID=track["id"])
            write_cues_for_track(db, content, hot, memory, overwrite=True)
        try:
            db.commit()  # also refuses if rekordbox was opened meanwhile
        except RuntimeError as e:
            raise Stop(f"Nothing was written. {e}") from e

    written = {}
    with open_library() as db:
        for track, hot, memory in plans:
            now = existing_cues(db, track["id"])
            if (len(now["existing"]), now["existing_memory"]) != (len(hot), len(memory)):
                raise Stop(
                    f"“{track['title']}” doesn't have the cues it should after writing. "
                    f"Your library from before is in Backups/{backup['name']}."
                )
            track.update(now)
            written[track["id"]] = now
    return {"written": written, "backup": backup}


def plan(playlist, choice, settings):
    """Turn one track's cue positions into rekordbox rows."""
    track = playlist.tracks.get(str(choice.get("id")))
    if track is None:
        raise Stop("An applied song isn't in the open playlist. Reload the playlist.")
    pad_of = {CUES[cue]: pad for pad, cue in settings["pads"].items() if cue != OFF}
    loop_ms = settings["loop_bars"] * bar_ms(track)

    hot, memory = {}, {}
    for letter, ms in choice["cues"].items():
        if letter not in pad_of:
            continue
        if type(ms) not in (int, float) or not 0 <= ms <= track["duration_ms"] + 1000:
            raise Stop(f"A cue on “{track['title']}” is outside the track.")
        slot = CUE_SYSTEM_BY_PAD[letter]
        early = ms if slot.memory_offset_bars == 0 else bars_before(
            track, ms, settings["memory_cue_bars_before"]
        )
        hot[letter] = {"position_ms": ms, "loop_end_ms": ms + loop_ms}
        memory[str(PADS.index(letter) + 1)] = {"position_ms": early, "loop_end_ms": early + loop_ms}
    if not hot:
        raise Stop(f"“{track['title']}” has no cues to write.")

    hot_rows, memory_rows = build_cue_rows(hot, memory if settings["memory_cues"] else {})
    colors = choice.get("colors", {})
    if not set(colors.values()) <= COLORS:
        raise Stop(f"A cue on “{track['title']}” has a color rekordbox doesn't use.")
    for row in hot_rows:
        letter = KIND_TO_PAD[row["Kind"]]
        row["Kind"] = PAD_TO_KIND[pad_of[letter]]
        if letter in colors:
            row["ColorTableIndex"], row["Color"] = colors[letter], -1
        row["Comment"] = HOT_NAMES.get(row["Comment"], row["Comment"])
    for row in memory_rows:
        row["Comment"] = MEMORY_NAMES.get(row["Comment"], row["Comment"])
    return track, hot_rows, memory_rows


def spread_out(playlist, choices, settings):
    """New positions for cues that share a spot, plus cues for empty pads."""
    result = {}
    for choice in choices:
        track = playlist.tracks.get(str(choice.get("id")))
        if track is None:
            raise Stop("A track isn't in the open playlist. Reload the playlist.")
        letters = [letter for letter in PADS if letter in choice["letters"]]
        cues = {letter: float(ms) for letter, ms in choice["cues"].items() if letter in PADS}
        spread = arrange(track, playlist.outlines[track["id"]], cues, letters, settings["loop_bars"])
        result[track["id"]] = {**{k: v for k, v in cues.items() if k not in letters}, **spread}
    return result


def bar_ms(track):
    return 4 * 60_000 / track["bpm"]


def bars_before(track, ms, bars):
    """The bar line this many bars earlier, but never before the first beat."""
    first, bar = track["first_bar_ms"], bar_ms(track)
    whole_bars = math.floor((ms - bars * bar - first) / bar + 0.01)
    return max(track["first_beat_ms"], first + whole_bars * bar)
