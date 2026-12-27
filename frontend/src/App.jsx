import { useCallback, useEffect, useRef, useState } from 'react'
import { getStatus, openPlaylist, quit, sayPageClosed, spreadOut, writeCues } from './api.js'
import { isSaved, losesCues, padLayout, plural, sameColors, sameCues, startingColors, startingCues, suggestedCues, wasted } from './cues.js'
import { ReplaceDialog, SettingsDialog, ShortcutsDialog } from './Dialogs.jsx'
import Editor from './Editor.jsx'

const SAVED = 'autocues-changes'

// Edits survive a page refresh. They're dropped if the library changed meanwhile.
function restoreEdits(tracks) {
  try {
    const saved = JSON.parse(sessionStorage.getItem(SAVED)) ?? {}
    return Object.fromEntries(
      tracks.filter((t) => saved[t.id]?.version === t.version).map((t) => [t.id, saved[t.id]]),
    )
  } catch {
    return {}
  }
}

export default function App() {
  const [running, setRunning] = useState(null) // rekordbox programs that are open
  const [locked, setLocked] = useState(false) // rekordbox can't start
  const [stopped, setStopped] = useState('')
  const [closed, setClosed] = useState(false)
  const [library, setLibrary] = useState(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [edits, setEdits] = useState({})
  const [currentId, setCurrentId] = useState(null)
  const [dialog, setDialog] = useState(null)
  const [zoom, setZoom] = useState(24) // bars in the close-up, kept from song to song
  const [quantize, setQuantize] = useState(true)
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState('')
  const started = useRef(false)

  useEffect(() => {
    window.addEventListener('pagehide', sayPageClosed)
    return () => window.removeEventListener('pagehide', sayPageClosed)
  }, [])

  useEffect(() => {
    if (closed) return
    let timer
    const look = async () => {
      try {
        const status = await getStatus()
        setRunning((old) => (old?.join() === status.running.join() ? old : status.running))
        setLocked(status.locked)
        setStopped('')
      } catch (e) {
        setStopped(e.message)
      }
      timer = setTimeout(look, 1500)
    }
    look()
    return () => clearTimeout(timer)
  }, [closed])

  const load = useCallback(async (playlist) => {
    setLoading(true)
    setError('')
    setMessage('')
    try {
      const data = await openPlaylist(playlist)
      setLibrary(data)
      setEdits(restoreEdits(data.tracks))
      setCurrentId((id) => (data.tracks.some((t) => t.id === id) ? id : data.tracks[0]?.id ?? null))
    } catch (e) {
      setError(e.message)
    } finally {
      setLoading(false)
    }
  }, [])

  // Start by itself as soon as rekordbox is closed
  useEffect(() => {
    if (running?.length === 0 && !started.current) {
      started.current = true
      load()
    }
  }, [running, load])

  useEffect(() => {
    if (!library) return
    try {
      sessionStorage.setItem(SAVED, JSON.stringify(edits))
    } catch { /* only affects refreshing the page */ }
  }, [edits, library])

  if (closed) return <Screen title="AutoCues is closed"><p>You can open rekordbox now. To use AutoCues again, close rekordbox and double-click AutoCues.bat.</p></Screen>
  if (stopped) return <Screen title="AutoCues has stopped"><p>Double-click AutoCues.bat to start it again. This page reconnects by itself.</p></Screen>
  if (!library) {
    if (running?.length) {
      return (
        <Screen title="Close rekordbox to start">
          <p>AutoCues only works while rekordbox is closed. It starts by itself once you close it.</p>
          <p className="faint">Still running: {running.join(', ')}. If this stays here after you close rekordbox, end it in Task Manager.</p>
        </Screen>
      )
    }
    if (error) return <Screen title="AutoCues couldn’t start"><p>{error}</p><button type="button" className="main" onClick={() => load()}>Try again</button></Screen>
    return <Screen title="Backing up your library"><p>Your playlist opens as soon as the backup is saved.</p></Screen>
  }

  const { tracks, settings } = library
  const cuesOf = (track) => edits[track.id]?.cues ?? startingCues(track)
  const colorsOf = (track) => edits[track.id]?.colors ?? startingColors(track)
  const change = (track, patch) => setEdits((all) => ({
    ...all,
    [track.id]: { version: track.version, ...all[track.id], ...patch },
  }))
  // Remembers which cues were removed on purpose, so they aren't filled in again
  const setCues = (track, cues) => {
    const before = [...Object.keys(cuesOf(track)), ...(edits[track.id]?.removed ?? [])]
    setMessage('')
    change(track, { cues, out: undefined, removed: before.filter((letter) => !(letter in cues)) })
  }
  const reset = (track) => {
    if (isChanged(track) && !window.confirm('Reset this song to the suggested cues? The changes you made to it will be lost.')) return
    setMessage('')
    change(track, { cues: suggestedCues(track), colors: {}, out: undefined, removed: [] })
  }
  const wasteOf = (track) => wasted(track, cuesOf(track), settings, edits[track.id]?.removed)
  const toSpread = tracks.filter((track) => wasteOf(track).any)
  const spread = async (list) => {
    setError('')
    const letters = Object.values(padLayout(settings)).filter(Boolean)
    try {
      const result = await spreadOut(list.map((track) => ({
        id: track.id,
        cues: cuesOf(track),
        letters: letters.filter((letter) => !edits[track.id]?.removed?.includes(letter)),
      })))
      setMessage('')
      list.forEach((track) => change(track, { cues: result[track.id], out: undefined }))
    } catch (e) {
      setError(e.message)
    }
  }
  const onPads = Object.values(padLayout(settings))
  const isChanged = (track) =>
    !sameCues(cuesOf(track), startingCues(track)) || !sameColors(colorsOf(track), startingColors(track))
  // What's on screen goes into rekordbox, except cues someone made there themselves
  const statusOf = (track) => {
    if (!isChanged(track) && isSaved(track, settings)) return 'Saved'
    if (!Object.keys(cuesOf(track)).some((letter) => onPads.includes(letter))) return 'No cues'
    const leaveOut = edits[track.id]?.out ?? (losesCues(track) && !isChanged(track))
    return leaveOut ? 'Left out' : 'Ready'
  }
  const ready = tracks.filter((track) => statusOf(track) === 'Ready')
  const toggle = (track) => {
    setMessage('')
    change(track, { out: statusOf(track) === 'Ready' })
  }
  const current = tracks.find((track) => track.id === currentId)
  const names = library.playlists.includes(settings.playlist) ? library.playlists : [settings.playlist, ...library.playlists]

  const unsaved = tracks.some(isChanged)
  const switchPlaylist = (name) => {
    if (unsaved && !window.confirm('Leave this playlist? Cue changes you haven’t saved will be lost.')) return
    load(name)
  }
  const leave = async () => {
    if (unsaved && !window.confirm('Quit AutoCues? Cue changes you haven’t saved will be lost.')) return
    try {
      await quit()
      setClosed(true)
    } catch (e) {
      setError(e.message)
    }
  }
  const following = tracks[tracks.indexOf(current) + 1]
  const save = async () => {
    setDialog(null)
    setSaving(true)
    setError('')
    setMessage('')
    try {
      const { written, backup } = await writeCues(ready.map((track) => ({ id: track.id, cues: cuesOf(track), colors: colorsOf(track) })))
      setLibrary((old) => ({
        ...old, backup, tracks: old.tracks.map((t) => (written[t.id] ? { ...t, ...written[t.id] } : t)),
      }))
      setEdits((all) => Object.fromEntries(Object.entries(all).map(([id, edit]) => [
        id, written[id] ? { version: written[id].version, removed: edit.removed } : edit,
      ])))
      setMessage(`Saved ${plural(ready.length, 'song')} to rekordbox. Your library from before is in Backups, ${backup.name}.`)
    } catch (e) {
      setError(e.message)
    } finally {
      setSaving(false)
    }
  }
  const losing = ready.filter(losesCues)

  return (
    <div className="app">
      <header className="bar">
        <strong>AutoCues</strong>
        <label>Playlist
          <select value={settings.playlist} disabled={loading} onChange={(event) => switchPlaylist(event.target.value)}>
            {names.map((name) => <option key={name}>{name}</option>)}
          </select>
        </label>
        <span className="hint">{loading ? 'Opening the playlist…' : `Library backed up, ${library.backup.total_mb} MB of backups in all.${locked ? ' rekordbox can’t open until you quit AutoCues.' : ''}`}</span>
        <button type="button" onClick={() => setDialog('settings')}>Settings</button>
        <button type="button" onClick={leave}>Quit AutoCues</button>
      </header>
      {(error || running?.length > 0) && (
        <p className="banner" role="alert">{error || 'rekordbox is open. You can keep editing, but close it before you save.'}</p>
      )}

      <nav className="tracks" aria-label="Songs" inert={saving}>
        {toSpread.length > 0 && (
          <div className="spread-all">
            <p>{plural(toSpread.length, 'song')} with cues that overlap, are out of order or are missing</p>
            <button type="button" onClick={() => spread(toSpread)}>Spread out cues on {toSpread.length === 1 ? 'it' : `all ${toSpread.length}`}</button>
          </div>
        )}
        {library.skipped.length > 0 && (
          <div className="spread-all">
            <p>{plural(library.skipped.length, 'song')} couldn’t be opened</p>
            <ul className="skipped">{library.skipped.map((song, i) => <li key={i}>{song.title} ({song.reason})</li>)}</ul>
          </div>
        )}
        <ul>
          {tracks.map((track) => (
            <Song key={track.id} track={track} status={statusOf(track)} current={track.id === currentId}
              onOpen={() => setCurrentId(track.id)} onToggle={() => toggle(track)} />
          ))}
        </ul>
      </nav>

      {current
        ? <div className="stage" inert={saving}>
            <Editor key={current.id} track={current} settings={settings} cues={cuesOf(current)}
              status={statusOf(current)} waste={wasteOf(current)} zoom={zoom} onZoom={setZoom}
              quantize={quantize} onQuantize={setQuantize}
              onSpread={() => spread([current])} onCues={(cues) => setCues(current, cues)}
              onUndo={() => change(current, { cues: undefined, colors: undefined, out: undefined, removed: [] })}
              colors={colorsOf(current)} changed={isChanged(current)}
              onColors={(colors) => { setMessage(''); change(current, { colors, out: undefined }) }}
              onReset={() => reset(current)} onShortcuts={() => setDialog('shortcuts')}
              onNext={following && (() => setCurrentId(following.id))} />
          </div>
        : <main className="empty"><h1>{library.problem ? 'Choose a playlist' : 'This playlist is empty'}</h1><p>{library.problem ?? 'Add songs to it in rekordbox, or choose another playlist above.'}</p></main>}

      <footer className="bar">
        <span role="status">
          {saving ? 'Backing up your library and saving…'
            : message || (ready.length ? `${plural(ready.length, 'song')} ready to save` : 'Nothing to save')}
        </span>
        <button type="button" className="main" disabled={!ready.length || loading || saving || running?.length > 0}
          onClick={() => (losing.length ? setDialog('replace') : save())}>
          {ready.length ? `Save ${plural(ready.length, 'song')} to rekordbox` : 'Save to rekordbox'}
        </button>
      </footer>

      {dialog === 'settings' && (
        <SettingsDialog settings={settings} onClose={() => setDialog(null)}
          onSaved={(saved) => {
            setLibrary({ ...library, settings: saved })
            setDialog(null)
            setMessage('')
            if (saved.loop_bars !== settings.loop_bars) load() // loops need new suggestions
          }} />
      )}
      {dialog === 'shortcuts' && <ShortcutsDialog onClose={() => setDialog(null)} />}
      {dialog === 'replace' && <ReplaceDialog tracks={losing} onSave={save} onClose={() => setDialog(null)} />}
    </div>
  )
}

function Song({ track, status, current, onOpen, onToggle }) {
  const row = useRef(null)
  useEffect(() => {
    if (current) row.current.scrollIntoView({ block: 'nearest' })
  }, [current])
  return (
    <li ref={row} className={current ? 'current' : ''}>
      <button type="button" className="open" aria-current={current} onClick={onOpen}>{track.title}</button>
      {status === 'Ready' || status === 'Left out' ? (
        <button type="button" className={status === 'Ready' ? 'status ready' : 'status'} onClick={onToggle}
          aria-label={`${track.title}: ${status}`} title={status === 'Ready' ? 'Click to leave out' : 'Click to include'}>
          {status}
        </button>
      ) : <span className="status">{status === 'Saved' ? '✓ Saved' : status}</span>}
    </li>
  )
}

function Screen({ title, children }) {
  return <main className="screen" aria-live="polite"><h1>{title}</h1>{children}</main>
}
