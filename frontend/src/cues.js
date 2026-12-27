// Cues are keyed by the letter djcues uses. The pad a cue sits on is a setting.
export const CUES = {
  A: { name: 'First beat', key: 'first beat', color: '#43c97c', colorId: 18 },
  B: { name: 'Loop in', key: 'loop in', color: '#43c97c', colorId: 18, loop: true },
  C: { name: 'Buildup', key: 'buildup', color: '#efc93d', colorId: 32 },
  D: { name: 'Drop', key: 'drop', color: '#ef5548', colorId: 42 },
  E: { name: 'Breakdown', key: 'breakdown', color: '#4c9df0', colorId: 1 },
  F: { name: 'Second drop', key: 'second drop', color: '#b07bea', colorId: 56 },
  G: { name: 'Outro', key: 'outro', color: '#35c3d6', colorId: 9 },
  H: { name: 'Loop out', key: 'loop out', color: '#f0923a', colorId: 0, loop: true },
}

/**
 * The hot cue colors rekordbox offers, by their number in its color table.
 * They're a little lighter here, so dark text is readable on all of them.
 */
export const COLORS = [
  { id: 45, name: 'Pink', color: '#ff6ba6' },
  { id: 49, name: 'Magenta', color: '#e873dc' },
  { id: 56, name: 'Purple', color: '#b07bea' },
  { id: 60, name: 'Violet', color: '#ab93ff' },
  { id: 62, name: 'Indigo', color: '#8791ff' },
  { id: 1, name: 'Blue', color: '#4c9df0' },
  { id: 5, name: 'Sky blue', color: '#7cccff' },
  { id: 9, name: 'Cyan', color: '#35c3d6' },
  { id: 14, name: 'Teal', color: '#3fae9f' },
  { id: 18, name: 'Green', color: '#43c97c' },
  { id: 22, name: 'Bright green', color: '#5be84b' },
  { id: 26, name: 'Lime', color: '#b5e63c' },
  { id: 30, name: 'Olive', color: '#c2ca3a' },
  { id: 32, name: 'Yellow', color: '#efc93d' },
  { id: 38, name: 'Orange', color: '#ea7f42' },
  { id: 42, name: 'Red', color: '#ef5548' },
]
const COLOR = Object.fromEntries(COLORS.map((c) => [c.id, c.color]))

/** The color to show for a cue. `colors` holds only the ones that were changed. */
export const colorOf = (letter, colors) => COLOR[colors[letter]] ?? CUES[letter].color

export const PADS = [...'ABCDEFGH']
const LETTER = Object.fromEntries(Object.entries(CUES).map(([letter, cue]) => [cue.key, letter]))

/** Pad letter -> cue letter, or null for a pad that is off. */
export const padLayout = (settings) =>
  Object.fromEntries(PADS.map((pad) => [pad, LETTER[settings.pads[pad]] ?? null]))

export const barMs = (track) => 240000 / track.bpm
export const beatMs = (track) => 60000 / track.bpm

/** The nearest bar line or beat inside the song. A song can start partway into a bar. */
export function snap(track, ms, unit) {
  const from = unit === barMs(track) ? track.first_bar_ms : track.first_beat_ms
  const first = Math.ceil((track.first_beat_ms - from) / unit - 0.01)
  const last = Math.floor((track.duration_ms - from) / unit)
  return from + Math.min(last, Math.max(first, Math.round((ms - from) / unit))) * unit
}

export const barNumber = (track, ms) =>
  Math.floor((ms - track.first_bar_ms) / barMs(track) + 0.02) + 1

export function clock(ms) {
  const tenths = Math.max(0, Math.round(ms / 100))
  const seconds = (tenths % 600) / 10
  return `${Math.floor(tenths / 600)}:${seconds.toFixed(1).padStart(4, '0')}`
}

/** True when every hot cue in the library is one AutoCues placed. */
export const cuedByUs = (track) =>
  track.existing.length > 0 && track.existing.every((cue) => cue.letter)

export const suggestedCues = (track) =>
  Object.fromEntries(Object.entries(track.suggested).map(([letter, cue]) => [letter, cue.ms]))

/** rekordbox already has these cues, on these pads. */
export function isSaved(track, settings) {
  const layout = padLayout(settings)
  return cuedByUs(track) && track.existing.every((cue) => layout[cue.pad] === cue.letter)
}

/** Saving would remove cues that AutoCues didn't make. */
export const losesCues = (track) =>
  track.existing.length + track.existing_memory > 0 && !cuedByUs(track)

/** Where editing starts: our own cues if the track has them, else the suggestions. */
export const startingCues = (track) =>
  cuedByUs(track)
    ? Object.fromEntries(track.existing.map((cue) => [cue.letter, cue.ms]))
    : suggestedCues(track)

/** Colors in rekordbox that differ from the cue's usual one. */
export const startingColors = (track) =>
  cuedByUs(track)
    ? Object.fromEntries(track.existing
        .filter((cue) => cue.color in COLOR && cue.color !== CUES[cue.letter].colorId)
        .map((cue) => [cue.letter, cue.color]))
    : {}

export const sameColors = (a, b) =>
  Object.keys(CUES).every((letter) => a[letter] === b[letter])

export function sameCues(a, b) {
  const letters = new Set([...Object.keys(a), ...Object.keys(b)])
  return [...letters].every((l) => l in a && l in b && Math.abs(a[l] - b[l]) < 2)
}

/**
 * What keeps a track's pads from all being useful: cues that share a spot,
 * cues that aren't in song order (A to H), and empty pads we have a suggestion for. Cues the person removed don't count.
 */
export function wasted(track, cues, settings, removed = []) {
  const letters = Object.values(padLayout(settings)).filter(Boolean).sort()
  const placed = letters.filter((l) => l in cues)
  const near = 0.9 * barMs(track)
  const shared = placed.flatMap((a, i) =>
    placed.slice(i + 1).filter((b) => Math.abs(cues[a] - cues[b]) < near).map((b) => [a, b]))
  const mixed = placed.slice(1).map((b, i) => [placed[i], b]).filter(([a, b]) => cues[b] <= cues[a] - near)
  const empty = letters.filter((l) => !(l in cues) && l in track.suggested && !removed.includes(l))
  const count = shared.length + mixed.length + empty.length
  return { shared, mixed, empty, any: track.phrases.length > 0 && count > 0 }
}

export const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`
