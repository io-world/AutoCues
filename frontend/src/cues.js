// Each song uses one profile for its hot cues and one for its memory cues.
// Randy fills pads A to H from left to right, so a letter is simply a pad.
// DJCues gives each letter a job, below, and the pad that job sits on is a setting.
export const PROFILES = { randy: 'Randy', djcues: 'DJCues' }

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

const PLAIN = '#43c97c' // what rekordbox shows for a cue without a color
const MEMORY_COLOR = ['#ff6ba6', '#ef5548', '#f0923a', '#efc93d', '#43c97c', '#35c3d6', '#4c9df0', '#b07bea']
export const memoryColor = (id) => MEMORY_COLOR[id] ?? PLAIN

/** What to call each cue and how to show it. `colors` holds only the colors that were changed. */
export function looksOf(hot, names, usual, colors) {
  return Object.fromEntries(PADS.map((letter) => {
    const cue = CUES[letter]
    const id = hot === 'randy' ? usual[letter] ?? 0 : cue.colorId
    return [letter, {
      name: hot === 'randy' ? names[letter] ?? 'Cue' : cue.name,
      usual: id,
      color: COLOR[colors[letter]] ?? (hot === 'randy' ? COLOR[id] ?? PLAIN : cue.color),
    }]
  }))
}

export const PADS = [...'ABCDEFGH']
const LETTER = Object.fromEntries(Object.entries(CUES).map(([letter, cue]) => [cue.key, letter]))

/** Pad letter -> cue letter, or null for a pad that is off. */
export const padLayout = (settings, hot) =>
  Object.fromEntries(PADS.map((pad) => [pad, hot === 'randy' ? pad : LETTER[settings.pads[pad]] ?? null]))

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

/** AutoCues placed every hot cue this song has in rekordbox. */
export const cuedByUs = (track) => track.saved.hot !== null

const hasProfile = (track) => Object.keys(track.suggested.randy).length > 0

/** Randy is the default. Songs already saved keep what they were saved with. */
export const startingHot = (track) => track.saved.hot ?? (hasProfile(track) ? 'randy' : 'djcues')
export const startingMemory = (track) => track.saved.memory ?? startingHot(track)
/** In the list of DJCues songs, every song is set to move over to Randy. */
export const movesToRandy = (track, view) => view === 'djcues' && track.saved.hot === 'djcues' && hasProfile(track)

export const suggestedCues = (track, hot) =>
  Object.fromEntries(Object.entries(track.suggested[hot]).map(([letter, cue]) => [letter, cue.ms]))

/** rekordbox already has these cues, on these pads. */
export function isSaved(track, settings) {
  const layout = padLayout(settings, track.saved.hot)
  return cuedByUs(track) && track.existing.every((cue) => layout[cue.pad] === cue.letter)
}

/** Saving would remove hot cues that AutoCues didn't make. */
export const losesCues = (track) => track.existing.length > 0 && !cuedByUs(track)

/** Where editing starts: what's saved if it's from this profile, else the suggestions. */
export const startingCues = (track, hot) =>
  track.saved.hot === hot
    ? Object.fromEntries(track.existing.map((cue) => [cue.letter, cue.ms]))
    : suggestedCues(track, hot)

/** Colors in rekordbox that differ from the cue's usual one. */
export const startingColors = (track, hot) =>
  track.saved.hot === hot
    ? Object.fromEntries(track.existing
        .filter((cue) => cue.color in COLOR && cue.color !== (cue.usual ?? CUES[cue.letter].colorId))
        .map((cue) => [cue.letter, cue.color]))
    : {}

export const sameColors = (a, b) =>
  Object.keys(CUES).every((letter) => a[letter] === b[letter])

/** Gives the pads back their left to right order after a cue was moved past another. */
export function inOrder(cues, colors) {
  const pads = Object.keys(cues).sort()
  const placed = Object.entries(cues).sort((a, b) => a[1] - b[1] || a[0].localeCompare(b[0]))
  const moved = Object.fromEntries(placed.map(([from], i) => [from, pads[i]]))
  return {
    moved,
    cues: Object.fromEntries(placed.map(([from, ms]) => [moved[from], ms])),
    colors: Object.fromEntries(Object.entries(colors).map(([from, id]) => [moved[from] ?? from, id])),
  }
}

export function sameCues(a, b) {
  const letters = new Set([...Object.keys(a), ...Object.keys(b)])
  return [...letters].every((l) => l in a && l in b && Math.abs(a[l] - b[l]) < 2)
}

/**
 * For the DJCues profile. What keeps a track's pads from all being useful: cues that share a spot,
 * cues that aren't in song order (A to H), and empty pads we have a suggestion for. Cues the person removed don't count.
 */
export function wasted(track, cues, settings, removed = []) {
  const suggested = track.suggested.djcues
  const letters = Object.values(padLayout(settings, 'djcues')).filter(Boolean).sort()
  const placed = letters.filter((l) => l in cues)
  const near = 0.9 * barMs(track)
  const shared = placed.flatMap((a, i) =>
    placed.slice(i + 1).filter((b) => Math.abs(cues[a] - cues[b]) < near).map((b) => [a, b]))
  const mixed = placed.slice(1).map((b, i) => [placed[i], b]).filter(([a, b]) => cues[b] <= cues[a] - near)
  const empty = letters.filter((l) => !(l in cues) && l in suggested && !removed.includes(l))
  const count = shared.length + mixed.length + empty.length
  return { shared, mixed, empty, any: track.phrases.length > 0 && count > 0 }
}

export const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`
