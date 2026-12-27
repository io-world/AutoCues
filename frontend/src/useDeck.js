import { useCallback, useEffect, useRef, useState } from 'react'
import { getAudio } from './api.js'

let shared // browsers only allow a few audio contexts, so every track uses this one

/**
 * Plays one track. Mount a fresh one per track. The whole file is decoded first, because seeking inside an
 * MP3 with <audio> can land in the wrong place, and cues have to be exact.
 */
export function useDeck(trackId) {
  const context = useRef(null)
  const buffer = useRef(null)
  const source = useRef(null)
  const startedAt = useRef(0)
  const offset = useRef(0)
  const [state, setState] = useState('loading') // loading | ready | failed
  const [problem, setProblem] = useState('')
  const [playing, setPlaying] = useState(false)
  const [position, setPosition] = useState(0)

  const now = useCallback(
    () => (source.current ? offset.current + (context.current.currentTime - startedAt.current) * 1000 : offset.current),
    [],
  )

  const halt = useCallback(() => {
    if (!source.current) return
    offset.current = now()
    source.current.onended = null
    source.current.stop()
    source.current = null
    setPlaying(false)
  }, [now])

  const start = useCallback((ms) => {
    if (!buffer.current) return
    halt()
    context.current.resume()
    const node = context.current.createBufferSource()
    node.buffer = buffer.current
    node.connect(context.current.destination)
    node.onended = () => {
      source.current = null
      offset.current = 0
      setPosition(0)
      setPlaying(false)
    }
    node.start(0, ms / 1000)
    startedAt.current = context.current.currentTime
    offset.current = ms
    source.current = node
    setPosition(ms)
    setPlaying(true)
  }, [halt])

  const seek = useCallback((ms) => {
    if (source.current) start(ms)
    else {
      offset.current = ms
      setPosition(ms)
    }
  }, [start])

  const toggle = useCallback(() => {
    if (source.current) {
      halt()
      setPosition(offset.current)
    } else start(offset.current)
  }, [halt, start])

  useEffect(() => {
    context.current = shared ??= new AudioContext()
    const abort = new AbortController()
    getAudio(trackId, abort.signal)
      .then((data) => context.current.decodeAudioData(data))
      .then((decoded) => {
        if (abort.signal.aborted) return
        buffer.current = decoded
        setState('ready')
      })
      .catch((error) => {
        if (abort.signal.aborted) return
        setProblem(error.name === 'EncodingError' ? 'This browser can’t play this file type.' : error.message)
        setState('failed')
      })
    return () => {
      abort.abort()
      halt()
      buffer.current = null
    }
  }, [trackId, halt])

  useEffect(() => {
    if (!playing) return
    let frame
    const tick = () => {
      setPosition(now())
      frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [playing, now])

  return { state, problem, playing, position, start, seek, toggle }
}
