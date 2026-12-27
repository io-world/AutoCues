import { useEffect, useRef, useState } from 'react'
import { getWaveform } from './api.js'
import {
  COLORS, CUES, PADS, barMs, barNumber, beatMs, clock, colorOf, cuedByUs, padLayout, sameCues, snap, suggestedCues,
} from './cues.js'
import { useDeck } from './useDeck.js'
import Waveform from './Waveform.jsx'

const CLOSEST = 2 // bars
const ZOOM_STEP = 1.5

export default function Editor({
  track, cues, colors, changed, status, settings, waste, zoom, onZoom, quantize, onQuantize, onCues, onColors, onUndo, onReset, onShortcuts, onSpread, onNext,
}) {
  const deck = useDeck(track.id)
  const [points, setPoints] = useState(null)
  const [selected, setSelected] = useState(null)
  const [view, setView] = useState(0) // the middle of the close-up when nothing plays
  const layout = padLayout(settings)
  const padOf = Object.fromEntries(Object.entries(layout).filter(([, l]) => l).map(([pad, l]) => [l, pad]))
  const bar = barMs(track)
  const beat = beatMs(track)

  useEffect(() => {
    let current = true
    getWaveform(track.id).then((data) => current && setPoints(data)).catch(() => {})
    return () => { current = false }
  }, [track.id])

  const widest = Math.max(CLOSEST, Math.ceil(track.duration_ms / bar))
  const bars = Math.min(zoom, widest)
  const setZoom = (next) => onZoom(Math.min(widest, Math.max(CLOSEST, next)))

  const move = (letter, ms) => onCues({ ...cues, [letter]: ms })
  const quantized = (ms, unit) => (quantize ? snap(track, ms, unit) : Math.max(0, Math.min(ms, track.duration_ms)))
  const moveInView = (letter, ms) => {
    move(letter, ms)
    setView(ms)
  }
  const nudge = (step) => selected in cues && moveInView(selected, quantized(cues[selected] + step, beat))
  const remove = (letter) => {
    const { [letter]: _, ...rest } = cues
    onCues(rest)
  }
  const hit = (letter) => {
    if (!letter) return
    setSelected(letter)
    if (!(letter in cues)) return
    setView(cues[letter])
    if (deck.state === 'ready') deck.start(cues[letter])
    else deck.seek(cues[letter])
  }

  useEffect(() => {
    const onKey = (event) => {
      if (event.ctrlKey || event.altKey || event.metaKey || document.querySelector('dialog[open]')) return
      if (event.target.closest('input, select')) return
      if (event.key === ' ' && !event.target.closest('button')) deck.toggle()
      else if (/^[1-8]$/.test(event.key)) hit(layout[PADS[event.key - 1]])
      else if (event.key.toLowerCase() === 'n') onNext?.()
      else if (event.key.toLowerCase() === 'q') onQuantize(!quantize)
      else if (event.key === '?') onShortcuts()
      else if (event.key === '+' || event.key === '=') setZoom(bars / ZOOM_STEP)
      else if (event.key === '-') setZoom(bars * ZOOM_STEP)
      else if (event.key === 'ArrowLeft' && selected) nudge(event.shiftKey ? -beat : -bar)
      else if (event.key === 'ArrowRight' && selected) nudge(event.shiftKey ? beat : bar)
      else return
      event.preventDefault()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  // The close-up follows the music, and stays where it was when the music stops
  useEffect(() => {
    if (deck.playing) setView(deck.position)
  }, [deck.playing, deck.position])
  const center = deck.playing ? deck.position : view
  const span = [center - (bars / 2) * bar, center + (bars / 2) * bar]

  const turnWheel = (event, pointer) => {
    if (event.shiftKey || Math.abs(event.deltaX) > Math.abs(event.deltaY)) {
      const step = ((event.deltaX || event.deltaY) / 1000) * bars * bar
      setView(Math.max(0, Math.min(center + step, track.duration_ms)))
      return
    }
    const next = Math.min(widest, Math.max(CLOSEST, bars * 1.0015 ** event.deltaY))
    // Keep what's under the pointer in place
    setView(Math.max(0, Math.min(pointer + (center - pointer) * (next / bars), track.duration_ms)))
    setZoom(next)
  }

  const wave = { track, points, cues, colors, padOf, selected, quantize, position: deck.position, onSelect: setSelected }
  const cue = selected && CUES[selected]
  const suggestion = selected && track.suggested[selected]
  const canReset = Object.keys(track.suggested).length > 0 
    && (Object.keys(colors).length > 0 || !sameCues(cues, suggestedCues(track)))

  return (
    <main className="editor">
      <header className="track-head">
        <div>
          <h1>{track.title}</h1>
          <div className="meta">
            <p>{[track.artist, `${track.bpm.toFixed(track.bpm % 1 ? 1 : 0)} BPM`, clock(track.duration_ms).split('.')[0]].filter(Boolean).join(', ')}</p>
            <Notice track={track} status={status} />
          </div>
        </div>
        <div className="song-actions">
          <button type="button" disabled={!changed} onClick={onUndo}
            title="Put back the cues this song had before you changed it">Undo changes</button>
          <button type="button" disabled={!canReset} onClick={onReset}
            title="Replace the cues on this song with AutoCues’ suggestions">Reset cues</button>
          <button type="button" className="main" disabled={!onNext} onClick={onNext}>Next song</button>
        </div>
      </header>

      {waste.any && <Waste {...waste} onSpread={onSpread} />}

      <div className="toolbar">
        <button type="button" className="play" onClick={deck.toggle} disabled={deck.state !== 'ready'}>
          <svg viewBox="0 0 12 12" aria-hidden="true">
            <path d={deck.playing ? 'M2 1h3v10H2zM7 1h3v10H7z' : 'M2 1l9 5-9 5z'} />
          </svg>
          {deck.playing ? 'Pause' : 'Play'}
        </button>
        <output className="time">{clock(deck.position)}</output>
        <span className="hint" role="status">
          {deck.state === 'loading' && 'Loading the music…'}
          {deck.state === 'failed' && deck.problem}
        </span>
        <button type="button" role="switch" className="quantize" aria-checked={quantize} onClick={() => onQuantize(!quantize)}
          title={quantize ? 'Clicks and cues land on the start of a bar' : 'Clicks and cues land exactly where you put them'}>
          Quantize <i aria-hidden="true" />
        </button>
        <div className="zoom" role="group" aria-label="Zoom">
          <span>Zoom</span>
          <button type="button" aria-label="Zoom out" disabled={bars >= widest} onClick={() => setZoom(bars * ZOOM_STEP)}>−</button>
          <output>{bars < 10 ? bars.toFixed(1).replace('.0', '') : Math.round(bars)} bars</output>
          <button type="button" aria-label="Zoom in" disabled={bars <= CLOSEST} onClick={() => setZoom(bars / ZOOM_STEP)}>+</button>
        </div>
        <button type="button" className="quiet" onClick={onShortcuts}>Shortcuts</button>
      </div>

      <Waveform {...wave} start={span[0]} end={span[1]} height={232} grid label="Close-up"
        onMove={move} onSeek={deck.seek} onWheel={turnWheel} />
      <Waveform {...wave} start={0} end={track.duration_ms} height={92} phrases span={span} label="Whole song"
        onMove={moveInView}
        onSelect={(letter) => { setSelected(letter); setView(cues[letter]) }}
        onSeek={(ms) => { deck.seek(ms); setView(ms) }} />

      <div className="pads">
        {PADS.map((pad) => {
          const letter = layout[pad]
          if (!letter) return <div key={pad} className="pad off"><b>{pad}</b><span>Off</span></div>
          const placed = letter in cues
          const unsure = placed && !cuedByUs(track) && track.suggested[letter]?.sure === false
            && Math.abs(track.suggested[letter].ms - cues[letter]) < 2
          return (
            <button key={pad} type="button" className={placed ? 'pad lit' : 'pad'} style={{ '--cue': colorOf(letter, colors) }}
              aria-pressed={selected === letter} onClick={() => hit(letter)}>
              <b>{pad}</b>
              <span>{CUES[letter].name}</span>
              <small>{placed ? `${clock(cues[letter])}, bar ${barNumber(track, cues[letter])}` : 'No cue'}</small>
              {unsure && <em>Best guess</em>}
            </button>
          )
        })}
      </div>

      <div className="cue-tools" style={cue && { '--cue': colorOf(selected, colors) }}>
        {!cue && <p>Hit a pad to hear its cue. You can move it from here.</p>}
        {cue && <strong>{padOf[selected]} {cue.name}</strong>}
        {cue && selected in cues && (
          <ColorPicker key={selected} letter={selected} colors={colors} onColors={onColors} />
        )}
        {cue && selected in cues && (
          <>
            <div className="nudge" role="group" aria-label={`Move ${cue.name}`}>
              <button type="button" aria-label="Bar earlier" onClick={() => nudge(-bar)}>← Bar</button>
              <button type="button" aria-label="Beat earlier" onClick={() => nudge(-beat)}>← Beat</button>
              <button type="button" aria-label="Beat later" onClick={() => nudge(beat)}>Beat →</button>
              <button type="button" aria-label="Bar later" onClick={() => nudge(bar)}>Bar →</button>
            </div>
            <button type="button" onClick={() => moveInView(selected, quantized(deck.position, bar))}>Move to playhead</button>
          </>
        )}
        {cue && !(selected in cues) && (
          <button type="button" onClick={() => moveInView(selected, quantized(deck.position, bar))}>Place at playhead</button>
        )}
        {cue && suggestion && !(Math.abs(suggestion.ms - cues[selected]) <= 2) && (
          <button type="button" onClick={() => moveInView(selected, suggestion.ms)}>Use suggestion, {clock(suggestion.ms)}</button>
        )}
        {cue && selected in cues && (
          <button type="button" className="quiet remove" onClick={() => remove(selected)}>Remove cue</button>
        )}
      </div>
    </main>
  )
}

/** Colors one cue on this song. The other songs keep theirs. */
function ColorPicker({ letter, colors, onColors }) {
  const [open, setOpen] = useState(false)
  const box = useRef(null)
  useEffect(() => {
    if (!open) return
    const close = (event) => {
      if (event.key === 'Escape' || (event.type === 'pointerdown' && !box.current.contains(event.target))) setOpen(false)
    }
    window.addEventListener('pointerdown', close)
    window.addEventListener('keydown', close)
    return () => {
      window.removeEventListener('pointerdown', close)
      window.removeEventListener('keydown', close)
    }
  }, [open])

  const usual = CUES[letter].colorId
  const current = colors[letter] ?? usual
  const choose = (id) => {
    const { [letter]: _, ...rest } = colors
    onColors(id === usual ? rest : { ...rest, [letter]: id })
    setOpen(false)
  }
  return (
    <div className="color" ref={box}>
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)}>
        <i style={{ background: colorOf(letter, colors) }} /> Color
      </button>
      {open && (
        <div className="palette" role="group" aria-label={`Color for ${CUES[letter].name.toLowerCase()}`}>
          {COLORS.map(({ id, name, color }) => (
            <button key={id} type="button" aria-label={name} title={name} aria-pressed={id === current}
              style={{ background: color }} onClick={() => choose(id)} />
          ))}
          <button type="button" className="usual" disabled={!(letter in colors)} onClick={() => choose(usual)}>
            Use the usual color
          </button>
        </div>
      )}
    </div>
  )
}

function Waste({ shared, mixed, empty, onSpread }) {
  const parts = [
    ...shared.map(([a, b]) => `${CUES[a].name} and ${CUES[b].name.toLowerCase()} share a spot.`),
    ...mixed.map(([a, b]) => `${CUES[b].name} comes before ${CUES[a].name.toLowerCase()}.`),
    ...(empty.length ? [`No cue for ${empty.map((l) => CUES[l].name.toLowerCase()).join(' or ')}.`] : []),
  ]
  return (
    <div className="waste">
      <p>{parts.join(' ')}</p>
      <button type="button" onClick={onSpread}>Spread out cues</button>
    </div>
  )
}

function Notice({ track, status }) {
  if (cuedByUs(track)) {
    return <p className="notice">{status === 'Saved' ? 'These are the cues in rekordbox now.' : 'This song has changes that aren’t in rekordbox yet.'}</p>
  }
  if (!track.phrases.length) {
    return (
      <p className="notice warn">
        rekordbox hasn’t analyzed this song’s phrases, so there are no suggestions. Place cues yourself, or analyze it in rekordbox with Phrase turned on.
      </p>
    )
  }
  const total = track.existing.length + track.existing_memory
  if (!total) return <p className="notice">Not in rekordbox yet. {status === 'Ready' ? 'These cues go in when you save.' : 'This song is left out.'}</p>
  const lead = status === 'Left out'
    ? 'Left out, so the cues you made in rekordbox stay. Move a cue here and saving replaces them:'
    : 'Saving replaces what’s in rekordbox now:'
  return (
    <p className="notice warn">
      {lead} {track.existing.map((c) => `pad ${c.pad} at ${clock(c.ms)}`).join(', ')}
      {track.existing.length > 0 && track.existing_memory > 0 && ' and '}
      {track.existing_memory > 0 && `${track.existing_memory} memory cue${track.existing_memory === 1 ? '' : 's'}`}.
    </p>
  )
}
