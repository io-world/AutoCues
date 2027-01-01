import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { barMs, beatMs, clock, memoryColor, snap } from './cues.js'

const FLAG = 22
// The close-up keeps flags and beat marks clear of the waveform
const FLAG_LANE = 26
const MARKS = 16

/** One stretch of the track, from `start` to `end` ms, with draggable cue flags. */
export default function Waveform({
  track, points, start, end, height, cues, looks, memory, padOf, selected, position,
  onSelect, onMove, onSettle, onSeek, onWheel, quantize, span, grid = false, phrases = false, label,
}) {
  const box = useRef(null)
  const canvas = useRef(null)
  const drag = useRef(null)
  const [width, setWidth] = useState(0)

  useLayoutEffect(() => {
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width))
    observer.observe(box.current)
    return () => observer.disconnect()
  }, [])

  const x = (ms) => ((ms - start) / (end - start)) * width
  const msAt = (event) => {
    const area = box.current.getBoundingClientRect()
    return start + ((event.clientX - area.left) / area.width) * (end - start)
  }

  const top = grid ? FLAG_LANE + MARKS : 0
  const bottom = height - (grid ? MARKS : 0)

  const drawWave = (c) => {
    const count = points.length / 4
    const perMs = count / track.duration_ms
    const middle = (top + bottom) / 2
    const room = (bottom - top) / 2 - 3
    for (let px = 0; px < width; px++) {
      const from = Math.floor((start + (px / width) * (end - start)) * perMs)
      const to = Math.max(from + 1, Math.floor((start + ((px + 1) / width) * (end - start)) * perMs))
      let peak = -1
      for (let i = Math.max(0, from); i < Math.min(to, count); i++) {
        if (peak < 0 || points[i * 4] > points[peak * 4]) peak = i
      }
      if (peak < 0) continue
      const [loud, r, g, b] = points.subarray(peak * 4, peak * 4 + 4)
      const tone = (v) => 62 + (v / 7) * 180
      c.fillStyle = `rgb(${tone(r)} ${tone(g)} ${tone(b)})`
      const half = Math.max(0.5, (loud / 31) * room)
      c.fillRect(px, middle - half, 1, half * 2)
    }
  }

  // Red marks where a bar starts and white on other beats, above and below the waveform
  const drawGrid = (c) => {
    const beat = beatMs(track)
    const gap = (beat / (end - start)) * width
    // Leave out lines that would crowd together
    const every = [1, 4, 16, 64].find((beats) => beats * gap >= 9) ?? 64
    const from = track.first_bar_ms
    const first = Math.ceil((Math.max(start, track.first_beat_ms - 1) - from) / beat / every) * every
    c.fillStyle = '#26232a'
    c.fillRect(0, 0, width, top)
    c.fillRect(0, bottom, width, height - bottom)
    for (let n = first; from + n * beat <= end; n += every) {
      const left = Math.round(x(from + n * beat))
      const bar = n % 4 === 0
      c.fillStyle = bar ? 'rgb(255 255 255 / 0.4)' : 'rgb(255 255 255 / 0.1)'
      c.fillRect(left, top, 1, bottom - top)
      c.fillStyle = bar ? '#ff3b30' : '#d8d2d6'
      const tick = bar ? MARKS - 3 : 6
      c.fillRect(left - 1, top - tick - 1, 3, tick)
      c.fillRect(left - 1, bottom + 1, 3, tick)
    }
  }

  // React's own wheel listener can't stop the page from scrolling too
  useEffect(() => {
    if (!onWheel) return
    const el = box.current
    const turn = (event) => {
      event.preventDefault()
      onWheel(event, msAt(event))
    }
    el.addEventListener('wheel', turn, { passive: false })
    return () => el.removeEventListener('wheel', turn)
  })

  useEffect(() => {
    if (!width) return
    const ratio = window.devicePixelRatio || 1
    const el = canvas.current
    el.width = width * ratio
    el.height = height * ratio
    const c = el.getContext('2d')
    c.scale(ratio, ratio)

    if (points?.length) drawWave(c)
    if (grid) drawGrid(c)
  }, [track, points, start, end, width, height, grid]) // eslint-disable-line

  // Flags that would overlap move down a row
  const rows = []
  const flags = Object.entries(cues)
    .filter(([letter, ms]) => padOf[letter] && ms >= start - 1 && ms <= end)
    .sort((a, b) => a[1] - b[1] || a[0].localeCompare(b[0]))
    .map(([letter, ms]) => {
      const left = x(ms)
      let row = rows.findIndex((edge) => left >= edge)
      if (row < 0) row = rows.length
      rows[row] = left + FLAG + 2
      return { letter, ms, left, row }
    })
    // A steady order in the page, or a flag being dragged past another lets go
    .sort((a, b) => a.letter.localeCompare(b.letter))

  // With quantize on, clicks and drags land on bars, or on beats with Shift
  const place = (ms, fine) =>
    quantize ? snap(track, ms, fine ? beatMs(track) : barMs(track)) : Math.max(0, Math.min(ms, track.duration_ms))

  const grab = (event, letter) => {
    event.stopPropagation()
    event.currentTarget.setPointerCapture(event.pointerId)
    drag.current = { letter, from: event.clientX, grip: msAt(event) - cues[letter], moved: false }
    onSelect(letter)
  }
  const release = () => {
    const { letter, last } = drag.current ?? {}
    drag.current = null
    if (last !== undefined) onSettle(letter, last)
  }
  const pull = (event) => {
    if (!drag.current) return
    if (!drag.current.moved && Math.abs(event.clientX - drag.current.from) < 4) return
    drag.current.moved = true
    drag.current.last = place(msAt(event) - drag.current.grip, event.shiftKey)
    onMove(drag.current.letter, drag.current.last)
  }

  return (
    <div className="wave" ref={box} style={{ height }} role="group" aria-label={label}
      onPointerDown={(event) => onSeek(place(msAt(event), event.shiftKey))}>
      <canvas ref={canvas} style={{ height }} aria-hidden="true" />
      {span && <i className="span" style={{ left: x(Math.max(start, span[0])), width: x(Math.min(end, span[1])) - x(Math.max(start, span[0])) }} />}
      {phrases && track.phrases.map((phrase) => (
        <span key={phrase.start_ms} className="phrase" title={`${phrase.label}, ${clock(phrase.start_ms)}`}
          style={{ left: x(phrase.start_ms), width: Math.max(0, x(phrase.end_ms) - x(phrase.start_ms) - 1) }}>
          {x(phrase.end_ms) - x(phrase.start_ms) > 46 && phrase.label}
        </span>
      ))}
      {memory.filter(({ ms }) => ms >= start && ms <= end).map(({ ms, name, color }, i) => (
        <svg key={i} className="memory" viewBox="0 0 12 10" role="img" aria-label={`Memory cue ${name}, ${clock(ms)}`}
          style={{ left: x(ms), bottom: phrases ? 19 : MARKS + 1, fill: memoryColor(color) }}>
          <title>{name}</title><path d="M6 0l6 10H0z" />
        </svg>
      ))}
      {flags.map(({ letter, ms, left, row }) => (
        <button key={letter} type="button" className="flag" aria-pressed={selected === letter}
          aria-label={`${looks[letter].name}, pad ${padOf[letter]}, ${clock(ms)}`}
          style={{ left, '--cue': looks[letter].color, '--row': row }}
          onPointerDown={(event) => grab(event, letter)} onPointerMove={pull}
          onPointerUp={release} onPointerCancel={release}
          onClick={() => onSelect(letter)}>
          {padOf[letter]}
        </button>
      ))}
      {position >= start && position <= end && <i className="playhead" style={{ left: x(position) }} />}
    </div>
  )
}
