import { useEffect, useRef, useState } from 'react'
import { saveSettings } from './api.js'
import { CUES, PADS, plural } from './cues.js'

export function Dialog({ title, onClose, children }) {
  const ref = useRef(null)
  useEffect(() => { ref.current.showModal() }, [])
  return (
    <dialog ref={ref} aria-label={title} onCancel={(event) => { event.preventDefault(); onClose() }}>
      <h2>{title}</h2>
      {children}
    </dialog>
  )
}

export function SettingsDialog({ settings, onSaved, onClose }) {
  const [draft, setDraft] = useState(settings)
  const [error, setError] = useState('')

  // Choosing a cue that's already on another pad swaps the two
  const choose = (pad, cue) => {
    const pads = { ...draft.pads }
    const other = cue !== 'off' && PADS.find((p) => p !== pad && pads[p] === cue)
    if (other) pads[other] = pads[pad]
    pads[pad] = cue
    setDraft({ ...draft, pads })
  }
  const save = async (event) => {
    event.preventDefault()
    try {
      onSaved(await saveSettings(draft))
    } catch (e) {
      setError(e.message)
    }
  }
  const number = (key) => ({
    type: 'number', max: 64, required: true, value: Number.isNaN(draft[key]) ? '' : draft[key],
    onChange: (event) => setDraft({ ...draft, [key]: event.target.valueAsNumber }),
  })

  return (
    <Dialog title="Settings" onClose={onClose}>
      <form onSubmit={save}>
        <fieldset className="pad-picker">
          <legend>What each pad holds with the DJCues profile</legend>
          {PADS.map((pad) => (
            <label key={pad}>
              <b>{pad}</b>
              <select value={draft.pads[pad]} onChange={(event) => choose(pad, event.target.value)}>
                {Object.values(CUES).map((cue) => <option key={cue.key} value={cue.key}>{cue.name}</option>)}
                <option value="off">Off</option>
              </select>
            </label>
          ))}
        </fieldset>
        <label className="row">DJCues loop length in bars <input min={1} {...number('loop_bars')} /></label>
        <label className="row">
          Save memory cues, with either profile
          <input type="checkbox" checked={draft.memory_cues} onChange={(event) => setDraft({ ...draft, memory_cues: event.target.checked })} />
        </label>
        {draft.memory_cues && (
          <label className="row">DJCues memory cues come this many bars early <input min={0} {...number('memory_cue_bars_before')} /></label>
        )}
        <p>These are kept in config.json. Loops and memory cues change on songs you save from now on, not on songs already saved.</p>
        {error && <p className="error" role="alert">{error}</p>}
        <div className="actions">
          <button type="button" className="quiet" onClick={onClose}>Cancel</button>
          <button type="submit" className="main">Save settings</button>
        </div>
      </form>
    </Dialog>
  )
}

/** Only shown when saving would remove cues that AutoCues didn't make. */
export function ReplaceDialog({ tracks, onSave, onClose }) {
  return (
    <Dialog title={`Replace cues on ${plural(tracks.length, 'song')}?`} onClose={onClose}>
      <p>{tracks.length === 1 ? 'This song has hot cues' : 'These songs have hot cues'} that AutoCues didn’t make. Saving replaces them with what’s on screen. Memory cues you added in rekordbox stay.</p>
      <ul className="write-list">
        {tracks.map((track) => (
          <li key={track.id}>
            <span>{track.title}</span>
            <span>{plural(track.existing.length, 'hot cue')} removed</span>
          </li>
        ))}
      </ul>
      <div className="actions">
        <button type="button" className="quiet" onClick={onClose}>Cancel</button>
        <button type="button" className="main" onClick={onSave}>Save to rekordbox</button>
      </div>
    </Dialog>
  )
}

const SHORTCUTS = [
  ['Space', 'Play or pause'],
  ['1 to 8', 'Play from the cue on pads A to H'],
  ['← →', 'Move the chosen cue by a bar'],
  ['Shift and ← →', 'Move it by a beat'],
  ['Shift and click or drag', 'Land on a beat, not a bar'],
  ['Q', 'Turn quantize on or off'],
  ['+ and −', 'Zoom the close-up. Scrolling over it works too.'],
  ['Shift and scroll', 'Move the close-up sideways'],
  ['N', 'Next song'],
  ['?', 'Show this list'],
]

export function ShortcutsDialog({ onClose }) {
  return (
    <Dialog title="Shortcuts" onClose={onClose}>
      <dl className="shortcuts">
        {SHORTCUTS.map(([keys, what]) => <div key={keys}><dt>{keys}</dt><dd>{what}</dd></div>)}
      </dl>
      <div className="actions"><button type="button" className="main" onClick={onClose}>Close</button></div>
    </Dialog>
  )
}
