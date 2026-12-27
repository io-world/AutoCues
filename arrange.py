"""Spread cues out: in song order A to H, each with its own spot, no pad empty.

Every cue is placed at once. Each possible spot has a cost for each cue: nothing
for staying put, more for moving, and more again for a spot that suits it badly.
The cheapest set of spots that runs A, B, C... from left to right wins.

Positions are in bars from the first beat. New spots come from rekordbox's own
phrases, or a whole number of 4-bar steps from the drop or the outro.
"""
import math

ORDER = "ABCDEFGH"
SAME_SPOT = 0.9  # bars: closer than this counts as the same spot
ROOMY = 4  # bars: cues closer than this are allowed, but avoided
SILENT = 0.12  # share of the track's loud level

# How much each cue resists being moved. The first beat and drop hardly ever move.
MOVE = {"A": 9, "B": 0.8, "C": 1, "D": 4, "E": 1, "F": 1.3, "G": 1.2, "H": 0.8}
LEAVE_OUT = 6  # only when a short track has no room; far more for a cue you have
OFF_PHRASE = 0.4


def arrange(track, points, cues, letters, loop_bars):
    """Return new cue positions in ms for the given cue letters."""
    song = Song(track, points, loop_bars)
    if not song.phrases:
        return dict(cues)
    given = {letter: song.bar(cues[letter]) for letter in ORDER if letter in cues and letter in letters}
    # djcues puts both loops on top of another cue. Those have no spot of their own to keep.
    for loop in "BH":
        if loop in given and any(abs(given[loop] - v) < SAME_SPOT for k, v in given.items() if k != loop):
            del given[loop]
    drop = given.get("D", song.end / 3)
    outro = given.get("G", song.phrases[-1][0])
    steps = [anchor + 4 * n for anchor in (drop, outro) for n in range(-200, 200)]
    spots = sorted({
        round(s, 3) for s in [0.0, *given.values(), *(p[0] for p in song.phrases), *steps]
        if -0.01 <= s < song.end - 1
    })

    # best[spot] = (cost so far, chosen spots), after placing the letters up to now
    best = {None: (0.0, {})}
    for letter in ORDER:
        if letter not in letters:
            continue
        skip = LEAVE_OUT * (5 if letter in cues else 1)
        following = {last: (cost + skip, chosen) for last, (cost, chosen) in best.items()}
        for spot in spots:
            own = song.cost(letter, spot, given.get(letter), drop, outro)
            if own is None:
                continue
            options = [
                (cost + own + gap, chosen) for last, (cost, chosen) in best.items()
                if (gap := crowding(last, spot, loop_bars)) is not None
            ]
            if options:
                cost, chosen = min(options, key=lambda option: option[0])
                key = (letter, spot)
                following[key] = (cost, {**chosen, letter: spot})
        best = following
    chosen = min(best.values(), key=lambda option: option[0])[1]
    return {
        letter: cues[letter] if letter in given and abs(spot - given[letter]) < 0.01 else song.ms(spot)
        for letter, spot in chosen.items()
    }


def crowding(last, spot, loop_bars):
    """Cost of putting a cue this soon after the one before, or None if it can't go there."""
    if last is None:
        return 0
    letter, before = last
    room = spot - before
    if room < SAME_SPOT:
        return None
    cost = 0 if room >= ROOMY - 0.05 else 0.5 if room >= 2 else 1
    return cost + (1 if letter == "B" and room < loop_bars - 0.05 else 0)


class Song:
    def __init__(self, track, points, loop_bars):
        self.first = track["first_beat_ms"]
        self.bar_ms = 240_000 / track["bpm"]
        self.points = points
        self.loop_bars = loop_bars
        self.per_ms = len(points) / track["duration_ms"] if track["duration_ms"] else 0
        self.end = self.bar(track["duration_ms"])
        self.phrases = [(self.bar(p["start_ms"]), self.bar(p["end_ms"])) for p in track["phrases"]]
        levels = sorted(self.energy(b, 1) for b in range(int(self.end)))
        self.loud = max(levels[int(len(levels) * 0.9)] if levels else 0, 0.05)

    def bar(self, ms):
        return (ms - self.first) / self.bar_ms

    def ms(self, bar):
        return self.first + bar * self.bar_ms

    def slice(self, start, end):
        return self.points[max(0, int(self.ms(start) * self.per_ms)):max(0, int(self.ms(end) * self.per_ms))]

    def energy(self, start, bars):
        part = self.slice(start, start + bars)
        return sum(p[0] for p in part) / len(part) if part else 0.0

    def level(self, start, bars):
        """Energy compared with the loud parts of this track, 0 to 1."""
        return min(1.0, self.energy(start, bars) / self.loud)

    def repeats(self, start):
        """How alike the two halves of a loop sound, 0 to 1."""
        half = self.loop_bars / 2
        a, b = self.slice(start, start + half), self.slice(start + half, start + 2 * half)
        if not a or not b:
            return 0.0
        gap = sum(
            (p[0] - q[0]) ** 2 + sum(((p[i] - q[i]) / 7) ** 2 for i in (1, 2, 3))
            for p, q in zip(a, b)
        ) / min(len(a), len(b)) / 4
        return max(0.0, 1 - 2 * math.sqrt(gap))

    def cost(self, letter, spot, given, drop, outro):
        """How badly a spot suits a cue, or None if the cue can't go there."""
        if given is not None and abs(spot - given) < 0.01:
            return 0
        if letter == "A":
            return MOVE["A"] if spot > 0.01 and given is not None else spot
        cost = MOVE[letter] if given is not None else 0
        on_phrase = any(abs(spot - start) < 0.05 for start, _ in self.phrases)
        if letter in "BH":
            if spot + self.loop_bars > self.end:
                return None
            quietest = min(self.level(spot + i, 1) for i in range(self.loop_bars))
            cost += 1 - 0.45 * self.repeats(spot) - 0.45 * quietest - 0.1 * on_phrase
            cost += 2.5 if quietest < SILENT else 0  # a loop of silence is no use
            return cost + (0.15 * spot / max(1, drop) if letter == "B" else 0.3 * abs(spot - outro) / 24)

        cost += 0 if on_phrase else OFF_PHRASE
        if letter == "C":  # about 8 bars before the drop
            return cost + 0.04 * abs(drop - 8 - spot)
        if letter == "D":
            return cost + 1 - self.level(spot, 8)
        if letter == "E":  # a dip
            return cost + 1.5 * self.level(spot, 8)
        if letter == "F":  # loud, and better still right after a dip
            return cost + 1 - self.level(spot, 8) + 0.4 * self.level(spot - 4, 4)
        return cost + 0.03 * abs(spot - outro)  # G
