// Cues are keyed by the letter djcues uses. The pad a cue sits on is a setting.
export const CUES = {
  A: { name: 'First beat', key: 'first beat', color: '#43c97c' },
  B: { name: 'Loop in', key: 'loop in', color: '#43c97c', loop: true },
  C: { name: 'Buildup', key: 'buildup', color: '#efc93d' },
  D: { name: 'Drop', key: 'drop', color: '#ef5548' },
  E: { name: 'Breakdown', key: 'breakdown', color: '#4c9df0' },
  F: { name: 'Second drop', key: 'second drop', color: '#b07bea' },
  G: { name: 'Outro', key: 'outro', color: '#35c3d6' },
  H: { name: 'Loop out', key: 'loop out', color: '#f0923a', loop: true },
}
export const PADS = [...'ABCDEFGH']
const LETTER = Object.fromEntries(Object.entries(CUES).map(([letter, cue]) => [cue.key, letter]))

/** Pad letter -> cue letter, or null for a pad that is off. */
export const padLayout = (settings) =>
  Object.fromEntries(PADS.map((pad) => [pad, LETTER[settings.pads[pad]] ?? null]))

export const barMs = (track) => 240000 / track.bpm
export const beatMs = (track) => 60000 / track.bpm

export function snap(track, ms, unit) {
  const steps = Math.max(0, Math.round((ms - track.first_beat_ms) / unit))
  const last = Math.floor((track.duration_ms - track.first_beat_ms) / unit)
  return track.first_beat_ms + Math.min(steps, last) * unit
}

export const barNumber = (track, ms) =>
  Math.floor((ms - track.first_beat_ms) / barMs(track) + 0.02) + 1

export function clock(ms) {
  const tenths = Math.max(0, Math.round(ms / 100))
  const seconds = (tenths % 600) / 10
  return `${Math.floor(tenths / 600)}:${seconds.toFixed(1).padStart(4, '0')}`
}

/** True when every hot cue in the library is one AutoCues placed. */
export const cuedByUs = (track) =>
  track.existing.length > 0 && track.existing.every((cue) => cue.letter)

const suggestedCues = (track) =>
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
