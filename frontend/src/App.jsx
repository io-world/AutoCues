import { useCallback, useEffect, useRef, useState } from 'react'
import { getStatus, openDjcuesSongs, openPlaylist, quit, sayPageClosed, spreadOut, writeCues } from './api.js'
import {
  isSaved, losesCues, movesToRandy, padLayout, plural, sameColors, sameCues, startingColors, startingCues, startingHot, startingMemory, suggestedCues, wasted,
} from './cues.js'
import { ReplaceDialog, SettingsDialog, ShortcutsDialog } from './Dialogs.jsx'
import Editor from './Editor.jsx'
import ProfileDialog from './ProfileDialog.jsx'

const SAVED = 'autocues-changes-2'
const DJCUES_SONGS = ' djcues' // starts with a space, so no playlist is called this
const LIST = { usual: 280, least: 200, key: 'autocues-list-width' }
const FILTERS = [
  ['all', 'All'], ['Ready', 'Ready'], ['Left out', 'Left out'], ['edited', 'Edited'], ['reviewed', 'Reviewed'], ['Saved', 'Saved'], ['No cues', 'No cues'],
]
const NO_WASTE = { shared: [], mixed: [], empty: [], any: false }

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

// Songs that were opened and then left for another one. Kept between sessions.
const REVIEWED = 'autocues-reviewed'
function savedReviews() {
  try {
    return new Set(JSON.parse(localStorage.getItem(REVIEWED)) ?? [])
  } catch {
    return new Set()
  }
}

function savedListWidth() {
  try {
    return Number(localStorage.getItem(LIST.key)) || LIST.usual
  } catch {
    return LIST.usual
  }
}

export default function App() {
  const [running, setRunning] = useState(null) // rekordbox programs that are open
  const [locked, setLocked] = useState(false) // rekordbox can't start
  const [stopped, setStopped] = useState('')
  const [closed, setClosed] = useState(false)
  const [library, setLibrary] = useState(null)
  const [loading, setLoading] = useState(false)
  const [progress, setProgress] = useState('')
  const [error, setError] = useState('')
  const [edits, setEdits] = useState({})
  const [currentId, setCurrentId] = useState(null)
  const [dialog, setDialog] = useState(null)
  const [zoom, setZoom] = useState(24) // bars in the close-up, kept from song to song
  const [filter, setFilter] = useState('all')
  const [reviewed, setReviewed] = useState(savedReviews)
  const [listWidth, setListWidth] = useState(savedListWidth)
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
        setProgress(status.progress)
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
      const data = await (playlist === DJCUES_SONGS ? openDjcuesSongs() : openPlaylist(playlist))
      setLibrary(data)
      setFilter('all')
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
  const moves = (track) => movesToRandy(track, library.view)
  const hotOf = (track) => edits[track.id]?.hot ?? (moves(track) ? 'randy' : startingHot(track))
  const memoryOf = (track) => edits[track.id]?.memory ?? (moves(track) ? 'randy' : startingMemory(track))
  const cuesOf = (track) => edits[track.id]?.cues ?? startingCues(track, hotOf(track))
  const colorsOf = (track) => edits[track.id]?.colors ?? startingColors(track, hotOf(track))
  const change = (track, patch) => setEdits((all) => ({
    ...all,
    [track.id]: { version: track.version, ...all[track.id], ...patch },
  }))
  // Remembers which cues were removed on purpose, so they aren't filled in again
  const setCues = (track, cues, colors) => {
    const before = [...Object.keys(cuesOf(track)), ...(edits[track.id]?.removed ?? [])]
    setMessage('')
    change(track, { cues, ...(colors && { colors }), out: undefined, removed: before.filter((letter) => !(letter in cues)) })
  }
  // Edits made under the other profile are put aside, so switching back brings them along
  const chooseHot = (track, hot) => {
    if (hot === hotOf(track)) return
    const { aside, cues, colors, removed } = edits[track.id] ?? {}
    setMessage('')
    change(track, {
      hot, cues: undefined, colors: undefined, removed: [], ...aside, aside: { cues, colors, removed }, out: undefined,
    })
  }
  const chooseMemory = (track, memory) => {
    setMessage('')
    change(track, { memory, out: undefined })
  }
  const reset = (track) => {
    if (isChanged(track) && !window.confirm('Reset this song to the suggested cues? The changes you made to it will be lost.')) return
    setMessage('')
    change(track, { cues: suggestedCues(track, hotOf(track)), colors: {}, out: undefined, removed: [] })
  }
  const wasteOf = (track) =>
    hotOf(track) === 'djcues' ? wasted(track, cuesOf(track), settings, edits[track.id]?.removed) : NO_WASTE
  const toSpread = tracks.filter((track) => wasteOf(track).any)
  const spread = async (list) => {
    setError('')
    const letters = Object.values(padLayout(settings, 'djcues')).filter(Boolean)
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
  const isChanged = (track) =>
    hotOf(track) !== startingHot(track) || memoryOf(track) !== startingMemory(track)
    || !sameCues(cuesOf(track), startingCues(track, hotOf(track)))
    || !sameColors(colorsOf(track), startingColors(track, hotOf(track)))
  // What's on screen goes into rekordbox, except cues someone made there themselves
  const statusOf = (track) => {
    if (!isChanged(track) && isSaved(track, settings)) return 'Saved'
    const onPads = Object.values(padLayout(settings, hotOf(track)))
    if (!Object.keys(cuesOf(track)).some((letter) => onPads.includes(letter))) return 'No cues'
    const leaveOut = edits[track.id]?.out ?? (losesCues(track) && !isChanged(track))
    return leaveOut ? 'Left out' : 'Ready'
  }
  const ready = tracks.filter((track) => statusOf(track) === 'Ready')
  const toggle = (track) => {
    setMessage('')
    change(track, { out: statusOf(track) === 'Ready' })
  }
  const keepReviews = (next) => {
    setReviewed(next)
    try {
      localStorage.setItem(REVIEWED, JSON.stringify([...next]))
    } catch { /* they just won't be remembered */ }
  }
  // Moving on from a song is what makes it reviewed
  const goTo = (id) => {
    if (id === currentId) return
    if (!reviewed.has(currentId)) keepReviews(new Set([...reviewed, currentId]))
    setCurrentId(id)
  }
  const clearReviews = () => {
    const ids = new Set(tracks.map((track) => track.id))
    keepReviews(new Set([...reviewed].filter((id) => !ids.has(id))))
  }
  const current = tracks.find((track) => track.id === currentId)
  const names = library.playlists.includes(settings.playlist) ? library.playlists : [settings.playlist, ...library.playlists]

  const wasEdited = (track) => (moves(track) ? !!(edits[track.id]?.cues || edits[track.id]?.colors) : isChanged(track))
  const unsaved = tracks.some((track) => wasEdited(track))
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
  const fits = (track, type) => {
    if (type === 'all') return true
    if (type === 'edited') return wasEdited(track)
    if (type === 'reviewed') return reviewed.has(track.id)
    return statusOf(track) === type
  }
  const shown = tracks.filter((track) => fits(track, filter))
  // Next song stays within the filter
  const following = tracks.slice(tracks.indexOf(current) + 1).find((track) => fits(track, filter))
  const save = async () => {
    setDialog(null)
    setSaving(true)
    setError('')
    setMessage('')
    try {
      const { written, backup } = await writeCues(ready.map((track) => ({
        id: track.id, hot: hotOf(track), memory: memoryOf(track), cues: cuesOf(track), colors: colorsOf(track),
      })))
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
    <div className="app" style={{ '--list': `${listWidth}px` }}>
      <header className="bar">
        <strong>AutoCues</strong>
        <label>Playlist
          <select value={library.view ? DJCUES_SONGS : settings.playlist} disabled={loading} onChange={(event) => switchPlaylist(event.target.value)}>
            <option value={DJCUES_SONGS}>All songs cued by DJCues</option>
            {names.map((name) => <option key={name}>{name}</option>)}
          </select>
        </label>
        <span className="hint">{loading ? `${progress || 'Opening the playlist'}…` : `Library backed up, ${library.backup.total_mb} MB of backups in all.${locked ? ' rekordbox can’t open until you quit AutoCues.' : ''}`}</span>
        <button type="button" onClick={() => setDialog('profile')}>Randy profile</button>
        <button type="button" onClick={() => setDialog('settings')}>Settings</button>
        <button type="button" onClick={leave}>Quit AutoCues</button>
      </header>
      {(error || running?.length > 0) && (
        <p className="banner" role="alert">{error || 'rekordbox is open. You can keep editing, but close it before you save.'}</p>
      )}

      <nav className="tracks" aria-label="Songs" inert={saving}>
        <div className="filters" role="group" aria-label="Show songs">
          {FILTERS.map(([type, name]) => {
            const count = tracks.filter((track) => fits(track, type)).length
            if (!count && type === 'No cues' && filter !== type) return null
            return (
              <button key={type} type="button" aria-pressed={filter === type} onClick={() => setFilter(type)}>
                {name} <small>{count}</small>
              </button>
            )
          })}
        </div>
        {filter === 'reviewed' && shown.length > 0 && (
          <p className="none">Songs you opened and moved on from. <button type="button" onClick={clearReviews}>Clear</button></p>
        )}
        {library.view && tracks.some(moves) && (
          <div className="spread-all">
            <p>{plural(tracks.filter(moves).length, 'song')} DJCues cued, shown with your profile. Saving replaces the DJCues cues. Click <b>Ready</b> to keep a song as it is.</p>
          </div>
        )}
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
          {shown.map((track) => (
            <Song key={track.id} track={track} status={statusOf(track)} current={track.id === currentId} reviewed={reviewed.has(track.id)}
              onOpen={() => goTo(track.id)} onToggle={() => toggle(track)} />
          ))}
        </ul>
        {tracks.length > 0 && !shown.length && <p className="none">No songs here right now. <button type="button" onClick={() => setFilter('all')}>Show all</button></p>}
      </nav>
      <Divider width={listWidth} onWidth={setListWidth} />

      {current
        ? <div className="stage" inert={saving}>
            <Editor key={current.id} track={current} settings={settings} cues={cuesOf(current)}
              status={statusOf(current)} waste={wasteOf(current)} zoom={zoom} onZoom={setZoom}
              quantize={quantize} onQuantize={setQuantize}
              onSpread={() => spread([current])} onCues={(cues, colors) => setCues(current, cues, colors)}
              hot={hotOf(current)} memory={memoryOf(current)}
              onHot={(hot) => chooseHot(current, hot)} onMemory={(memory) => chooseMemory(current, memory)}
              onUndo={() => change(current, {
                hot: undefined, memory: undefined, cues: undefined, colors: undefined, aside: undefined, out: undefined, removed: [],
              })}
              colors={colorsOf(current)} changed={isChanged(current)}
              onColors={(colors) => { setMessage(''); change(current, { colors, out: undefined }) }}
              onReset={() => reset(current)} onShortcuts={() => setDialog('shortcuts')}
              onNext={following && (() => goTo(following.id))} />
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
            if (saved.loop_bars !== settings.loop_bars) load(library.view ? DJCUES_SONGS : undefined) // loops need new suggestions
          }} />
      )}
      {dialog === 'profile' && (
        <ProfileDialog profile={library.profile} allPlaylists={library.playlists} disabled={running?.length > 0}
          onClose={() => setDialog(null)}
          onChanged={({ profile, suggested }) => setLibrary((old) => ({
            ...old, profile, tracks: old.tracks.map((t) => ({ ...t, suggested: suggested[t.id] ?? t.suggested })),
          }))} />
      )}
      {dialog === 'shortcuts' && <ShortcutsDialog onClose={() => setDialog(null)} />}
      {dialog === 'replace' && <ReplaceDialog tracks={losing} onSave={save} onClose={() => setDialog(null)} />}
    </div>
  )
}

/** Drag it to make the song list wider or narrower. Remembered for next time. */
function Divider({ width, onWidth }) {
  const grip = useRef(null)
  const resize = (next) => {
    const most = Math.max(LIST.least, window.innerWidth - 720) // leaves room for the song
    const fitted = Math.round(Math.min(most, Math.max(LIST.least, next)))
    onWidth(fitted)
    try {
      localStorage.setItem(LIST.key, fitted)
    } catch { /* it just won't be remembered */ }
  }
  const onKeyDown = (event) => {
    const step = { ArrowLeft: -20, ArrowRight: 20 }[event.key]
    if (!step) return
    event.preventDefault()
    event.stopPropagation() // arrows also move cues
    resize(width + step)
  }
  return (
    <div className="divider" role="separator" aria-orientation="vertical" aria-label="Width of the song list" tabIndex={0}
      aria-valuenow={width} aria-valuemin={LIST.least} title="Drag to resize. Double-click to reset."
      onPointerDown={(event) => {
        event.preventDefault()
        event.currentTarget.setPointerCapture(event.pointerId)
        grip.current = event.clientX - width
      }}
      onPointerMove={(event) => grip.current !== null && resize(event.clientX - grip.current)}
      onPointerUp={() => { grip.current = null }} onPointerCancel={() => { grip.current = null }}
      onDoubleClick={() => resize(LIST.usual)} onKeyDown={onKeyDown} />
  )
}

function Song({ track, status, current, reviewed, onOpen, onToggle }) {
  const row = useRef(null)
  useEffect(() => {
    if (current) row.current.scrollIntoView({ block: 'nearest' })
  }, [current])
  return (
    <li ref={row} className={`${current ? 'current' : ''} ${reviewed ? 'reviewed' : ''}`}>
      <button type="button" className="open" aria-current={current} title={reviewed ? `${track.title} (reviewed)` : track.title} onClick={onOpen}>{track.title}</button>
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
