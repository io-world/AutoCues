"""Everything that touches the rekordbox library: checks, backups, reading, writing.

Two profiles can place cues, and each song uses one for its hot cues and one for
its memory cues:

- RANDY fills pads A to H from left to right. A letter is simply a pad. See style.py.
- DJCUES gives every letter a job (A first beat, D drop...). Which pad that job goes
  on comes from config.json and only matters when writing.
"""
import csv
import hashlib
import logging
import math
import re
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
from djcues.models import BeatGrid
from djcues.strategy import CueStrategy
from djcues.writer import build_cue_rows, write_cues_for_track
from pyrekordbox import Rekordbox6Database
from pyrekordbox.anlz import structs
from sqlcipher3 import dbapi2 as sqlcipher

import style
from arrange import arrange
from settings import CUES, OFF, PADS, Stop

log = logging.getLogger("autocues")
logging.getLogger("pyrekordbox").setLevel(logging.ERROR)  # hides "PVDI not supported"

# pyrekordbox rejects a song's whole analysis unless this field has the one value it
# knows. rekordbox also writes 0x02000002. Nothing here uses the field, so accept any.
next(field for field in structs.PQT2.subcons if field.name == "u1").subcon = Int32ub

BACKUPS = Path(__file__).resolve().parent / "Backups"
RECORD = Path(__file__).resolve().parent / "Cue record.csv"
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
DJCUES_MEMORY = {slot.memory_cue_label for slot in CUE_SYSTEM_BY_PAD.values()} | set(MEMORY_NAMES.values())
RANDY, DJCUES = "randy", "djcues"
# Memory cues have their own eight colors: red, aqua, pink and green
MEMORY_COLORS = {"drop": 1, "break": 5, "later": 0, "other": 4}
MOST_MEMORY = 10  # Pioneer players show no more than this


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
        self.songs = {}  # what the Randy profile looks at
        self.profile = None
        self.skipped = []  # songs that couldn't be read
        self.progress = ""

    def use_profile(self, profile):
        """Suggest again with another version of the Randy profile."""
        self.profile = profile
        for track_id, track in self.tracks.items():
            track["suggested"][RANDY] = his_suggestions(profile, self.songs[track_id], track)

    def load(self, name, loop_bars, profile=None, all_djcues=False):
        """Load a playlist, or every song DJCues cued, whichever playlist it's in.

        Returns the names of all playlists for the picker.
        """
        try:
            return self._load(name, loop_bars, profile, all_djcues)
        finally:
            self.progress = ""

    def _load(self, name, loop_bars, profile, all_djcues):
        with open_library() as db:
            lists = [p for p in db.get_playlist() if p.Attribute not in (FOLDER, SMART_PLAYLIST)]
            names = sorted({p.Name for p in lists}, key=str.lower)
            matches = [p for p in lists if p.Name == name]
            tracks, outlines, waveforms, files, songs, skipped = {}, {}, {}, {}, {}, []
            problem = None
            if all_djcues:
                contents = songs_by_djcues(db)
                if not contents:
                    problem = "No songs have DJCues cues any more."
            elif not matches:
                problem = f"There is no playlist named “{name}” in rekordbox. Choose one above."
            elif len(matches) > 1:
                problem = f"{len(matches)} playlists are named “{name}”. Rename the extras in rekordbox."
            else:
                songs_in = sorted(db.get_playlist_songs(PlaylistID=matches[0].ID), key=lambda s: s.TrackNo or 0)
                contents = [song.Content for song in songs_in]
            if not problem:
                for n, content in enumerate(contents):
                    if n % 5 == 0:
                        self.progress = f"Opening song {n + 1} of {len(contents)}"
                    if content is None or content.ID in tracks:
                        continue
                    if not content.BPM:
                        skipped.append({"title": content.Title or "Untitled", "reason": "rekordbox has no BPM for it"})
                        continue
                    try:
                        points, detail = waveform(db, content)
                        length_ms = len(detail) / 4 / POINTS_PER_SECOND * 1000
                        track = describe(db, content, points, length_ms, loop_bars)
                        song = his_view(track, detail)
                        track["suggested"] = {
                            RANDY: his_suggestions(profile, song, track), DJCUES: track["suggested"],
                        }
                    except Exception:  # one odd song shouldn't keep the rest from opening
                        log.exception("Couldn't read “%s” (%s)", content.Title, content.ID)
                        skipped.append({"title": content.Title or "Untitled", "reason": "see autocues.log"})
                        continue
                    tracks[content.ID], songs[content.ID] = track, song
                    outlines[content.ID] = points
                    waveforms[content.ID] = detail
                    files[content.ID] = Path(content.FolderPath or "")
        self.tracks, self.files, self.songs, self.profile = tracks, files, songs, profile
        self.outlines, self.waveforms, self.skipped = outlines, waveforms, skipped
        return names, problem


def songs_by_djcues(db):
    """Songs whose hot cues all came from the DJCues profile, by title."""
    names = {}
    for cue in db.get_cue():
        if cue.Kind:
            names.setdefault(cue.ContentID, set()).add(cue.Comment or "")
    ids = [song for song, found in names.items() if found <= LETTER_BY_LABEL.keys()]
    contents = [content for content in map(lambda i: db.get_content(ID=i), ids) if content is not None]
    return sorted(contents, key=lambda c: (c.Title or "").lower())


def his_view(track, detail):
    """The song as style.py sees it: one value per bar."""
    detail = np.frombuffer(detail, np.uint8).reshape(-1, 4)
    per_ms, bar = POINTS_PER_SECOND / 1000, bar_ms(track)
    loud, tone = style.bar_levels(
        detail[:, 0] / 31, detail[:, 1:].astype(float), track["first_bar_ms"] * per_ms, bar * per_ms,
    )
    phrases = {bar_number(track, p["start_ms"]): re.sub(r"\d+$", "", p["label"]) for p in track["phrases"]}
    return style.Song(loud, tone, phrases)


def his_suggestions(profile, song, track):
    if not profile:
        return {}
    return {
        pad: {"ms": bar_start(track, bar), "sure": chance > 0.3}
        for pad, (bar, chance) in zip(PADS, style.suggest(profile, song).items())
    }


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
         "letter": LETTER_BY_LABEL.get(c.Comment), "color": c.ColorTableIndex or 0}
        for c in rows if c.Kind
    ]
    memory = [c for c in rows if not c.Kind]
    saved = None
    if hot and all(cue["letter"] for cue in hot):
        saved = DJCUES
    elif hot and all(style.is_ours(cue["label"]) for cue in hot) and len({cue["pad"] for cue in hot}) == len(hot):
        saved = RANDY
        for cue in hot:
            cue["letter"] = cue["pad"]
    colors = style.active_colors() if saved == RANDY else {}
    for cue in hot:
        cue["usual"] = colors[style.kind_of(cue["label"])] if saved == RANDY else None
    state = repr([(c.ID, c.Kind, c.InMsec, c.OutMsec, c.Comment, c.ColorTableIndex) for c in rows])
    return {
        "existing": hot,
        "existing_memory": len(memory),
        "saved": {
            "hot": saved,
            "memory": RANDY if any(style.is_ours(c.Comment) for c in memory)
            else DJCUES if any(c.Comment in DJCUES_MEMORY for c in memory) else None,
        },
        "version": hashlib.sha1(state.encode()).hexdigest()[:12],
    }


def made_by_hand(cue):
    """A memory cue someone added in rekordbox. Saving keeps these."""
    return not cue.Kind and not style.is_ours(cue.Comment) and cue.Comment not in DJCUES_MEMORY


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

    expected = {}
    with open_library() as db:
        for track, hot, memory in plans:
            if existing_cues(db, track["id"])["version"] != track["version"]:
                raise Stop(
                    f"The cues on “{track['title']}” changed in rekordbox since you opened "
                    "this playlist. Nothing was written. Reload the playlist and check it again."
                )
            content = db.get_content(ID=track["id"])
            kept = 0
            for cue in db.get_cue(ContentID=track["id"]).all():
                if made_by_hand(cue):
                    kept += 1
                else:
                    db.delete(cue)
            del memory[max(0, MOST_MEMORY - kept):]
            expected[track["id"]] = (len(hot), len(memory) + kept)
            write_cues_for_track(db, content, hot, memory)
        try:
            db.commit()  # also refuses if rekordbox was opened meanwhile
        except RuntimeError as e:
            raise Stop(f"Nothing was written. {e}") from e

    written = {}
    with open_library() as db:
        for track, _, _ in plans:
            now = existing_cues(db, track["id"])
            if (len(now["existing"]), now["existing_memory"]) != expected[track["id"]]:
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
    hot, memory = choice.get("hot", DJCUES), choice.get("memory", DJCUES)
    if not {hot, memory} <= {RANDY, DJCUES}:
        raise Stop("That profile doesn't exist. Reload the page.")
    cues, colors = choice["cues"], choice.get("colors", {})
    for letter, ms in cues.items():
        if letter not in PADS or type(ms) not in (int, float) or not 0 <= ms <= track["duration_ms"] + 1000:
            raise Stop(f"A cue on “{track['title']}” is outside the track.")
    if not set(colors.values()) <= COLORS:
        raise Stop(f"A cue on “{track['title']}” has a color rekordbox doesn't use.")
    if hot == RANDY:
        hot_rows = his_hot_rows(playlist, track, cues, colors)
    else:
        hot_rows = djcues_rows(track, cues, settings)[0]
        color_hot_rows(hot_rows, colors, settings)
    if not hot_rows:
        raise Stop(f"“{track['title']}” has no cues to write.")
    return track, hot_rows, memory_rows(playlist, track, hot, memory, cues, settings)


def look(playlist, choice, settings):
    """What a song's cues would be called and colored, and where its memory cues go."""
    track, hot_rows, memory = plan(playlist, {**choice, "colors": {}}, settings)
    return {
        "names": {KIND_TO_PAD[row["Kind"]]: row["Comment"] for row in hot_rows},
        "colors": {KIND_TO_PAD[row["Kind"]]: row["ColorTableIndex"] or 0 for row in hot_rows},
        "memory": [{"ms": row["InMsec"], "name": row["Comment"], "color": row["Color"]} for row in memory],
    }


def memory_rows(playlist, track, hot, memory, cues, settings):
    """Memory cues go with the cues on screen, or with their own profile's suggestions."""
    if not settings["memory_cues"]:
        return []
    if memory != hot:
        cues = {letter: cue["ms"] for letter, cue in track["suggested"][memory].items()}
    if memory == DJCUES:
        return djcues_rows(track, cues, settings)[1]
    return [
        cue_row(0, ms, name, MEMORY_COLORS[style.kind_of(name)], None)
        for _, ms, name in his_names(playlist, track, cues)
    ]


def his_names(playlist, track, cues):
    """[(pad, ms, name)] from left to right."""
    placed = sorted(cues.items(), key=lambda cue: (cue[1], cue[0]))
    called = style.names(playlist.songs[track["id"]], [bar_number(track, ms) for _, ms in placed])
    return [(pad, ms, name) for (pad, ms), name in zip(placed, called)]


def his_hot_rows(playlist, track, cues, colors):
    usual = (playlist.profile or {}).get("colors", style.COLORS)
    return [
        cue_row(PAD_TO_KIND[pad], ms, name, -1, colors.get(pad, usual[style.kind_of(name)]))
        for pad, ms, name in his_names(playlist, track, cues)
    ]


def cue_row(kind, ms, name, color, table_color):
    """One cue that isn't a loop, with the fields djcues writes."""
    return {
        "Kind": kind, "InMsec": int(ms), "InFrame": 0, "InMpegFrame": 0, "InMpegAbs": 0,
        "OutMsec": -1, "OutFrame": -1, "OutMpegFrame": -1, "OutMpegAbs": -1,
        "Color": color, "ColorTableIndex": table_color, "ActiveLoop": -1,
        "Comment": name, "BeatLoopSize": 0, "CueMicrosec": 0,
    }


def djcues_rows(track, cues, settings):
    """Hot and memory cue rows the djcues way: fixed jobs, loops, and early memory cues."""
    pad_of = pads_by_letter(settings)
    loop_ms = settings["loop_bars"] * bar_ms(track)
    hot, memory = {}, {}
    for letter, ms in cues.items():
        if letter not in pad_of:
            continue
        slot = CUE_SYSTEM_BY_PAD[letter]
        early = ms if slot.memory_offset_bars == 0 else bars_before(
            track, ms, settings["memory_cue_bars_before"]
        )
        hot[letter] = {"position_ms": ms, "loop_end_ms": ms + loop_ms}
        memory[str(PADS.index(letter) + 1)] = {"position_ms": early, "loop_end_ms": early + loop_ms}
    hot_rows, memory_cues = build_cue_rows(hot, memory)
    for row in hot_rows:
        row["Kind"] = PAD_TO_KIND[pad_of[KIND_TO_PAD[row["Kind"]]]]
        row["Comment"] = HOT_NAMES.get(row["Comment"], row["Comment"])
    for row in memory_cues:
        row["Comment"] = MEMORY_NAMES.get(row["Comment"], row["Comment"])
    return hot_rows, memory_cues


def color_hot_rows(rows, colors, settings):
    letter_on = {pad: letter for letter, pad in pads_by_letter(settings).items()}
    for row in rows:
        letter = letter_on[KIND_TO_PAD[row["Kind"]]]
        if letter in colors:
            row["ColorTableIndex"], row["Color"] = colors[letter], -1


def pads_by_letter(settings):
    return {CUES[cue]: pad for pad, cue in settings["pads"].items() if cue != OFF}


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


def bar_number(track, ms):
    """Bars from the one the beat grid starts in, which is 0."""
    return round((ms - track["first_bar_ms"]) / bar_ms(track))


def bar_start(track, bar):
    return max(track["first_beat_ms"], track["first_bar_ms"] + bar * bar_ms(track))


def bars_before(track, ms, bars):
    """The bar line this many bars earlier, but never before the first beat."""
    first, bar = track["first_bar_ms"], bar_ms(track)
    whole_bars = math.floor((ms - bars * bar - first) / bar + 0.01)
    return max(track["first_beat_ms"], first + whole_bars * bar)


# --- who cued what -----------------------------------------------------------


def cued_by(names, djcues_names):
    """Who placed these cues, going by their names."""
    if not names:
        return "None"
    found = {
        "AutoCues (Randy)" if style.is_ours(name)
        else "AutoCues (DJCues)" if name in djcues_names else "You"
        for name in names
    }
    return " and ".join(sorted(found, reverse=True))


def write_record():
    """List every cued song in the library and who cued it, in Cue record.csv."""
    with open_library() as db:
        hot, memory = {}, {}
        for cue in db.get_cue():
            (hot if cue.Kind else memory).setdefault(cue.ContentID, []).append(cue)
        names = {p.ID: p.Name for p in db.get_playlist() if p.Attribute not in (FOLDER, SMART_PLAYLIST)}
        lists = {}
        for song in db.get_playlist_songs():
            if song.PlaylistID in names:
                lists.setdefault(song.ContentID, set()).add(names[song.PlaylistID])
        rows = []
        for content in db.get_content():
            mine, warn = hot.get(content.ID, []), memory.get(content.ID, [])
            if not mine and not warn:
                continue
            rows.append([
                content.Title or "Untitled", content.ArtistName or "",
                cued_by([c.Comment or "" for c in mine], LETTER_BY_LABEL), len({c.Kind for c in mine}),
                cued_by([c.Comment or "" for c in warn], DJCUES_MEMORY), len(warn),
                max(str(c.created_at)[:10] for c in mine + warn), "; ".join(sorted(lists.get(content.ID, []))), content.ID,
            ])
    rows.sort(key=lambda row: (row[2], row[0].lower()))
    with RECORD.open("w", encoding="utf-8-sig", newline="") as file:  # Excel needs the BOM
        out = csv.writer(file)
        out.writerow(["Song", "Artist", "Hot cues by", "Hot cues", "Memory cues by", "Memory cues", "Last cue added", "Playlists", "rekordbox ID"])
        out.writerows(rows)
    return len(rows)


# --- learning the Randy profile ---------------------------------------------


def songs_he_cued(playlists, progress=lambda text: None):
    """Songs in these playlists that he cued himself, ready for style.learn.

    He never adds memory cues, so a song that has any was cued by an app. So was a
    song whose cues have our names.
    """
    found = []
    with open_library() as db:
        lists = [p for p in db.get_playlist() if p.Name in playlists and p.Attribute not in (FOLDER, SMART_PLAYLIST)]
        ids = dict.fromkeys(s.ContentID for p in lists for s in db.get_playlist_songs(PlaylistID=p.ID))
        for n, content_id in enumerate(ids):
            if n % 10 == 0:
                progress(f"Reading song {n + 1} of {len(ids)}")
            content = db.get_content(ID=content_id)
            cues = his_cues(db.get_cue(ContentID=content_id))
            if content is None or not content.BPM or len(cues) < style.FEW:
                continue
            try:
                track, detail = outline_only(db, content)
                song = his_view(track, detail)
            except Exception:  # one odd song shouldn't stop the learning
                log.exception("Couldn't learn from “%s” (%s)", content.Title, content.ID)
                continue
            bars = {bar_number(track, ms): color for ms, color in cues}
            bars = {bar: color for bar, color in sorted(bars.items()) if 0 <= bar < song.count}
            if len(bars) >= style.FEW:
                found.append({
                    "id": content.ID, "title": content.Title or "Untitled",
                    "song": (song, list(bars), bars), "group": title_group(content),
                    "mark": hashlib.sha1(repr(sorted(bars.items())).encode()).hexdigest()[:10],
                })
    return found


def his_cues(rows):
    """[(ms, color)] for a song he cued himself, or nothing.

    Some songs hold several copies of a pad from an old library import. The newest wins.
    """
    rows = list(rows)
    if any(not c.Kind or c.Comment in LETTER_BY_LABEL or style.is_ours(c.Comment) for c in rows):
        return []
    newest = {}
    for cue in sorted(rows, key=lambda c: (str(c.created_at)[:10], bool(c.ColorTableIndex), str(c.created_at))):
        newest[cue.Kind] = (cue.InMsec, cue.ColorTableIndex or 0)
    return list(newest.values())


def title_group(content):
    """Remixes of one song count as the same song when checking the profile."""
    return re.sub(r"\W", "", re.split(r"[-(\[]", (content.Title or "").lower())[0]) or str(content.ID)


def outline_only(db, content):
    """Just the grid, phrases and waveform. Much faster than `describe`."""
    _, detail = waveform(db, content)
    if not detail:
        raise ValueError("no waveform")
    bpm, first, number = content.BPM / 100, None, 1
    for path, file in analysis_files(db, content).items():
        for tag in file.tags if path.suffix == ".DAT" else ():
            if tag.type == "PQTZ" and len(tag.get()[0]):
                beats, _, times = tag.get()
                number, first = int(beats[0]), float(times[0]) * 1000
    if first is None:
        raise ValueError("no beat grid")
    grid = BeatGrid(bpm=bpm, first_beat_ms=first)
    return {
        "bpm": bpm, "first_beat_ms": first, "first_bar_ms": first - (number - 1) * 60_000 / bpm,
        "phrases": [{"label": p.label, "start_ms": p.position_ms} for p in djcues.db._extract_phrases(content, grid)],
    }, detail
