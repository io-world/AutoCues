"""Place cues the way the owner does, learned from the songs he cued himself.

Nothing here touches rekordbox. Songs come in as one loudness and one color value
per bar, and cues are bar numbers counted from the bar the beat grid starts in.

1. `features` describes every bar: how loud it is, how much changes there, how it
   lines up with the drops and rekordbox's phrases.
2. `learn` finds which of those make him put a cue somewhere (a logistic
   regression), and how far apart his cues usually are.
3. `suggest` picks up to eight bars that fit both.

A profile is a plain dict, so every version can be kept as a readable JSON file.
"""
import json
import re
from collections import Counter
from datetime import datetime
from pathlib import Path

import numpy as np

FOLDER = Path(__file__).resolve().parent / "profiles"
ACTIVE = FOLDER / "active.json"
MOST = 8  # one cue per pad
CLOSEST = 4  # bars between suggested cues
WEAK = 0.1  # below this chance a spot isn't good enough, and the pad stays empty
GAP_WEIGHT = 0.5
FEW = 5  # songs with fewer cues than this weren't finished, so they aren't learned from
PHRASES = ("Intro", "Up", "Down", "Chorus", "Verse", "Bridge", "Outro")
# Hot cue color numbers he uses, in case a version has too few colored songs to tell
COLORS = {"drop": 42, "break": 5, "later": 45, "other": 0}
# The names we give his cues. djcues never uses these, so they show who made a cue.
NAME = re.compile(r"(Intro|Build \d+|Drop \d+|Break \d+)( \+\d+)?")


# --- describing a song ------------------------------------------------------


def bar_levels(heights, colors, first_bar, per_bar):
    """Average height and color of each bar. Positions are in waveform points."""
    count = max(0, int((len(heights) - first_bar) / per_bar))
    loud, tone = np.zeros(count), np.zeros((count, 3))
    for bar in range(count):
        part = slice(max(0, int(first_bar + bar * per_bar)), max(0, int(first_bar + (bar + 1) * per_bar)))
        if len(heights[part]):
            loud[bar] = heights[part].mean()
            tone[bar] = (heights[part][:, None] * colors[part]).mean(0)
    return loud, tone


class Song:
    def __init__(self, loud, tone, phrases):
        """`phrases` maps the bar a phrase starts on to its label."""
        self.count = len(loud)
        self.loud = np.minimum(1.2, loud / (np.percentile(loud, 92) or 1)) if len(loud) else loud
        self.tone = tone / (np.percentile(tone, 92, axis=0) + 1e-6) if len(loud) else tone
        self.phrases = phrases
        self._features = None

    def level(self, start, end, of=None):
        part = (self.loud if of is None else of)[max(0, start):max(0, end)]
        return float(part.mean()) if len(part) else 0.0

    def features(self):
        if self._features is None:
            self._features = np.array([self._bar(*shared) for shared in self._shared()], float)
        return self._features

    def _shared(self):
        n, level = self.count, self.level
        new = np.zeros(n)
        new[1:] = np.abs(np.diff(self.loud)) + np.abs(np.diff(self.tone, axis=0)).sum(1)
        eight = max(range(8), key=lambda k: new[k::8].sum())
        sixteen = max(range(16), key=lambda k: new[k::16].sum())
        rise = np.array([level(b, b + 8) - level(b - 4, b) for b in range(n)])
        drops = []
        for b in np.argsort(-rise, kind="stable"):
            if all(abs(b - d) > 12 for d in drops):
                drops.append(int(b))
            if len(drops) == 2:
                break
        first, second = (sorted(drops) + [n, n])[:2]
        return [(b, n, new, eight, sixteen, first, second) for b in range(n)]

    def _bar(self, b, n, new, eight, sixteen, first, second):
        level, bass, high = self.level, self.tone[:, 0], self.tone[:, 2]
        after, before = level(b, b + 4), level(b - 4, b)
        bass_lift = level(b, b + 4, bass) - level(b - 4, b, bass)
        label = self.phrases.get(b)
        return [
            after, before, after - before, level(b, b + 8) - level(b - 8, b), abs(after - before),
            level(b, b + 1) - level(b - 1, b), new[b], max(new[max(0, b - 2):b + 3]) == new[b],
            bass_lift, abs(bass_lift), level(b, b + 4, high) - level(b - 4, b, high),
            b % 4 == eight % 4, (b - eight) % 8 == 0, (b - sixteen) % 16 == 0,
            (b - first) % 8 == 0, (b - first) % 16 == 0, b == first, b == second,
            b == first - 8, b == first - 16, b == first - 32, b == first + 16, b == first + 32,
            b == second - 8, b == second - 16, b == second + 16, b == second + 32,
            label is not None, any(abs(b - p) == 1 for p in self.phrases) and label is None,
            b / n, (b / n) ** 2, b < 4, b > n - 9, *(label == p for p in PHRASES),
        ]


# --- suggesting -------------------------------------------------------------


def chances(profile, song):
    """How likely he is to put a cue on each bar, 0 to 1."""
    model = profile["model"]
    x = (song.features() - np.array(model["mean"])) / np.array(model["scale"])
    return 1 / (1 + np.exp(-np.clip(x @ np.array(model["weights"]) + model["base"], -30, 30)))


def suggest(profile, song):
    """Up to eight bars, as {bar: chance}. Fewer if there aren't eight good spots."""
    if song.count < CLOSEST:
        return {}
    chance = chances(profile, song)
    gaps, total = profile["gaps"], sum(profile["gaps"].values())
    gap = lambda bars: GAP_WEIGHT * np.log((gaps.get(str(bars), 0) + 0.5) / total)
    score = np.log(np.clip(chance, 1e-4, 0.999))
    spots = sorted(int(b) for b in np.argsort(-chance, kind="stable")[:45])

    # rounds[k][bar] = (best score with k + 1 cues ending here, the cue before)
    rounds = [{b: (score[b], None) for b in spots}]
    while len(rounds) < MOST:
        last, following = rounds[-1], {}
        for b in spots:
            options = [(last[a][0] + score[b] + gap(b - a), a) for a in spots if a in last and b - a >= CLOSEST]
            if options:
                following[b] = max(options)
        if not following:
            break
        rounds.append(following)
    b = max(rounds[-1], key=lambda bar: rounds[-1][bar][0])
    chosen = []
    for step in reversed(rounds):
        chosen.append(b)
        b = step[b][1]
    return {b: float(chance[b]) for b in sorted(chosen) if chance[b] >= WEAK}


# --- names and colors -------------------------------------------------------


def names(song, bars):
    """What to call cues on these bars, in order: Intro, Build 1, Drop 1, Drop 1 +16..."""
    bars = sorted(bars)
    kinds, loud = [], False
    for b in bars:
        after, before = song.level(b, b + 4), song.level(b - 4, b)
        kind = None
        # Loud for the first time since the intro or a break counts too
        if after >= 0.8 and (not loud or (before < 0.72 and after - before > 0.15)):
            kind, loud = "Drop", True
        elif before >= 0.72 and after < 0.65 and before - after > 0.15:
            kind, loud = "Break", False
        kinds.append(kind)
    result, section, start, drops, breaks = [], "Intro", None, 0, 0
    for i, (b, kind) in enumerate(zip(bars, kinds)):
        if kind == "Drop":
            drops += 1
            section, start = f"Drop {drops}", b
            result.append(section)
        elif kind == "Break":
            breaks += 1
            section, start = f"Break {breaks}", b
            result.append(section)
        elif kinds[i + 1:i + 2] == ["Drop"] and bars[i + 1] - b <= 16 and song.level(b, b + 4) < 0.8:
            result.append(f"Build {drops + 1}")
        elif start is None:  # Intro has no marker of its own, so count from the first one
            result.append("Intro")
            start = b
        else:
            result.append(f"{section} +{b - start}")
    return result


def kind_of(name):
    """Which of his colors a name gets."""
    if " +" in name:
        return "later" if name.startswith("Drop") else "other"
    return {"Drop": "drop", "Break": "break"}.get(name.split()[0], "other")


def is_ours(name):
    return bool(NAME.fullmatch(name or ""))


# --- learning ---------------------------------------------------------------


def learn(songs, match=None):
    """Make a profile from [(Song, his bars, {bar: color})]."""
    x = np.vstack([song.features() for song, _, _ in songs])
    y = np.concatenate([np.isin(np.arange(song.count), bars) for song, bars, _ in songs]).astype(float)
    mean, scale = x.mean(0), x.std(0)
    scale[scale == 0] = 1
    weights, base = fit((x - mean) / scale, y)
    gaps = Counter(b - a for _, bars, _ in songs for a, b in zip(bars, bars[1:]))
    return {
        "model": {"mean": tidy(mean), "scale": tidy(scale), "weights": tidy(weights), "base": round(base, 5)},
        "gaps": {str(gap): n for gap, n in sorted(gaps.items())},
        "colors": his_colors(songs),
        "habits": habits(songs),
        "match": match,
    }


def tidy(values):
    return [round(float(v), 5) for v in values]


def fit(x, y, pull=3.0, rounds=40):
    """Logistic regression by Newton's method. `pull` keeps the weights small."""
    x = np.column_stack([x, np.ones(len(x))])
    ridge = np.diag([pull] * (x.shape[1] - 1) + [0.0])
    w = np.zeros(x.shape[1])
    for _ in range(rounds):
        p = 1 / (1 + np.exp(-np.clip(x @ w, -30, 30)))
        step = np.linalg.solve((x * (p * (1 - p))[:, None]).T @ x + ridge + 1e-8 * np.eye(len(w)),
                               x.T @ (y - p) - ridge @ w)
        w += step
        if np.abs(step).max() < 1e-7:
            break
    return w[:-1], float(w[-1])


def check(songs, groups, parts=6):
    """Share of his cues found on the exact bar, on songs left out of the learning."""
    order = {group: i % parts for i, group in enumerate(sorted(set(groups)))}
    found = total = 0
    for part in range(parts):
        rest = [s for s, g in zip(songs, groups) if order[g] != part]
        held = [s for s, g in zip(songs, groups) if order[g] == part]
        if not rest or not held:
            continue
        hits, cues = score(learn(rest), held)
        found, total = found + hits, total + cues
    return found / total if total else 0.0


def score(profile, songs):
    """(cues found on the exact bar, cues he placed)"""
    return (sum(len(set(bars) & set(suggest(profile, song))) for song, bars, _ in songs),
            sum(len(bars) for _, bars, _ in songs))


def his_colors(songs):
    used = {kind: Counter() for kind in COLORS}
    for song, bars, colors in songs:
        if not any(colors.values()):
            continue  # he didn't color this song at all
        for bar, name in zip(bars, names(song, bars)):
            used[kind_of(name)][colors.get(bar, 0)] += 1
    return {kind: count.most_common(1)[0][0] if sum(count.values()) >= 20 else COLORS[kind]
            for kind, count in used.items()}


def habits(songs):
    """A few plain numbers, to show what changes between two versions."""
    gaps = Counter(b - a for _, bars, _ in songs for a, b in zip(bars, bars[1:]))
    total = sum(gaps.values()) or 1
    lead = Counter()
    for song, bars, _ in songs:
        called = names(song, bars)
        if "Drop 1" in called and called.index("Drop 1"):
            i = called.index("Drop 1")
            lead[bars[i] - bars[i - 1]] += 1
    return {
        "cues_per_song": round(sum(len(bars) for _, bars, _ in songs) / max(1, len(songs)), 1),
        "gap_8": round(gaps[8] / total, 3),
        "gap_16": round(gaps[16] / total, 3),
        "before_drop_8": round(lead[8] / (sum(lead.values()) or 1), 3),
        "before_drop_16": round(lead[16] / (sum(lead.values()) or 1), 3),
    }


# --- versions ---------------------------------------------------------------


def versions():
    """Every saved version, oldest first. Files are never changed or deleted."""
    found = []
    for file in FOLDER.glob("v*.json"):
        try:
            found.append(json.loads(file.read_text(encoding="utf-8")))
        except (OSError, ValueError):
            continue
    return sorted((p for p in found if "version" in p), key=lambda p: p["version"])


def active():
    """The version in use, or None if there isn't one yet."""
    saved = versions()
    try:
        number = json.loads(ACTIVE.read_text(encoding="utf-8"))["version"]
    except (OSError, ValueError, KeyError, TypeError):
        number = None
    return next((p for p in saved if p["version"] == number), saved[-1] if saved else None)


def active_colors():
    """The colors of the version in use. Kept in memory, since every song asks for them."""
    stamp = ACTIVE.stat().st_mtime_ns if ACTIVE.exists() else 0
    if _colors.get("stamp") != stamp:
        _colors.update(stamp=stamp, colors=(active() or {}).get("colors", COLORS))
    return _colors["colors"]


_colors = {}


def use(number):
    if number not in {p["version"] for p in versions()}:
        raise ValueError(f"There is no version {number}.")
    FOLDER.mkdir(exist_ok=True)
    ACTIVE.write_text(json.dumps({"version": number}) + "\n", encoding="utf-8")


def save(profile):
    """Keep a profile as the next version and start using it."""
    FOLDER.mkdir(exist_ok=True)
    number = max((int(f.stem[1:]) for f in FOLDER.glob("v*.json") if f.stem[1:].isdigit()), default=0) + 1
    profile = {"version": number, "made": datetime.now().strftime("%Y-%m-%d %H:%M"), **profile}
    with (FOLDER / f"v{number}.json").open("x", encoding="utf-8") as file:  # "x" never overwrites
        file.write(json.dumps(profile, indent=1, ensure_ascii=False) + "\n")
    use(number)
    return profile
