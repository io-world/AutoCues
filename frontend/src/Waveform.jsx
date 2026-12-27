import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { CUES, barMs, beatMs, clock, snap } from './cues.js'

const FLAG = 22

/** One stretch of the track, from `start` to `end` ms, with draggable cue flags. */
export default function Waveform({
  track, points, start, end, height, cues, padOf, selected, position,
  onSelect, onMove, onSeek, onWheel, span, grid = false, phrases = false, label,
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

    if (grid) {
      // Beats, bars and groups of 4 bars, leaving out lines that would crowd together
      const beat = beatMs(track)
      const gap = (beat / (end - start)) * width
      const every = [1, 4, 16, 64].find((beats) => beats * gap >= 9) ?? 64
      const first = Math.max(0, Math.ceil((start - track.first_beat_ms) / beat / every) * every)
      for (let n = first; track.first_beat_ms + n * beat <= end; n += every) {
        c.fillStyle = n % 16 === 0 ? '#6b646e' : n % 4 === 0 ? '#474149' : '#2a262c'
        c.fillRect(Math.round(x(track.first_beat_ms + n * beat)), 0, 1, height)
      }
    }
    if (!points?.length) return
    const count = points.length / 4
    const perMs = count / track.duration_ms
    const middle = height / 2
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
      const half = Math.max(0.5, (loud / 31) * (middle - 3))
      c.fillRect(px, middle - half, 1, half * 2)
    }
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

  const grab = (event, letter) => {
    event.stopPropagation()
    event.currentTarget.setPointerCapture(event.pointerId)
    drag.current = { letter, from: event.clientX, grip: msAt(event) - cues[letter], moved: false }
    onSelect(letter)
  }
  const release = () => {
    drag.current = null
  }
  const pull = (event) => {
    if (!drag.current) return
    if (!drag.current.moved && Math.abs(event.clientX - drag.current.from) < 4) return
    drag.current.moved = true
    onMove(drag.current.letter, snap(track, msAt(event) - drag.current.grip, event.shiftKey ? beatMs(track) : barMs(track)))
  }

  return (
    <div className="wave" ref={box} style={{ height }} role="group" aria-label={label}
      onPointerDown={(event) => onSeek(Math.max(0, Math.min(msAt(event), track.duration_ms)))}>
      <canvas ref={canvas} style={{ height }} aria-hidden="true" />
      {span && <i className="span" style={{ left: x(Math.max(start, span[0])), width: x(Math.min(end, span[1])) - x(Math.max(start, span[0])) }} />}
      {phrases && track.phrases.map((phrase) => (
        <span key={phrase.start_ms} className="phrase" title={`${phrase.label}, ${clock(phrase.start_ms)}`}
          style={{ left: x(phrase.start_ms), width: Math.max(0, x(phrase.end_ms) - x(phrase.start_ms) - 1) }}>
          {x(phrase.end_ms) - x(phrase.start_ms) > 46 && phrase.label}
        </span>
      ))}
      {flags.map(({ letter, ms, left, row }) => (
        <button key={letter} type="button" className="flag" aria-pressed={selected === letter}
          aria-label={`${CUES[letter].name}, pad ${padOf[letter]}, ${clock(ms)}`}
          style={{ left, '--cue': CUES[letter].color, '--row': row }}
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
