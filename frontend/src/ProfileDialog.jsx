import { useEffect, useState } from 'react'
import { getStatus, planProfile, saveProfile, useProfile as switchProfile } from './api.js'
import { COLORS, plural } from './cues.js'
import { Dialog } from './Dialogs.jsx'

const percent = (share) => `${Math.round(share * 100)}%`
const colorName = (id) => COLORS.find((c) => c.id === id)?.name ?? 'None'
const HABITS = [
  ['match', 'Your cues it finds on the exact bar', percent],
  ['cues_per_song', 'Cues per song', (n) => n],
  ['gap_8', '8 bars between cues', percent],
  ['gap_16', '16 bars between cues', percent],
  ['before_drop_8', 'Last cue 8 bars before the drop', percent],
  ['before_drop_16', 'Last cue 16 bars before the drop', percent],
]
const COLOR_ROWS = [['drop', 'Drop color'], ['break', 'Break color'], ['later', 'Later in a drop']]

/** The Randy profile: its versions, and updating it. Nothing changes without a yes. */
export default function ProfileDialog({ profile, allPlaylists, disabled, onChanged, onClose }) {
  const [chosen, setChosen] = useState(profile.learned_from)
  const [plan, setPlan] = useState(null)
  const [busy, setBusy] = useState('')
  const [progress, setProgress] = useState('')
  const [error, setError] = useState('')
  const [done, setDone] = useState('')

  useEffect(() => {
    if (busy !== 'plan') return
    const timer = setInterval(() => getStatus().then((s) => setProgress(s.progress)).catch(() => {}), 700)
    return () => clearInterval(timer)
  }, [busy])

  const run = async (kind, action, after) => {
    setBusy(kind)
    setProgress('')
    setError('')
    setDone('')
    try {
      after(await action())
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy('')
    }
  }
  const check = () => run('plan', () => planProfile(chosen), setPlan)
  const save = () => run('save', saveProfile, (data) => {
    onChanged(data)
    setPlan(null)
    setDone(`Version ${data.profile.active} is saved and in use.`)
  })
  const choose = (version) => run('use', () => switchProfile(version), (data) => {
    onChanged(data)
    setPlan(null)
    setDone(`Now using version ${version}. Songs you haven’t saved or changed have new suggestions.`)
  })
  const toggle = (name) => {
    setPlan(null)
    setChosen((old) => (old.includes(name) ? old.filter((n) => n !== name) : [...old, name]))
  }

  return (
    <Dialog title="Randy profile" onClose={busy ? () => {} : onClose}>
      <p>It learns from songs you cued yourself. Songs with memory cues, or cues AutoCues placed, don’t count.</p>

      {plan ? <Plan plan={plan} /> : (
        <>
          <details className="sources">
            <summary>Learns from {plural(chosen.length, 'playlist')}</summary>
            <ul>
              {allPlaylists.map((name) => (
                <li key={name}><label><input type="checkbox" checked={chosen.includes(name)} disabled={!!busy} onChange={() => toggle(name)} /> {name}</label></li>
              ))}
            </ul>
          </details>
          <h3>Versions</h3>
          {profile.versions.length === 0 && <p>None yet. Choose playlists above, then check for updates.</p>}
          <ul className="versions">
            {profile.versions.map((v) => (
              <li key={v.version}>
                <strong>Version {v.version}</strong>
                <span>{v.made}, {plural(v.songs, 'song')}, {percent(v.match)} match</span>
                {v.version === profile.active ? <em>In use</em>
                  : <button type="button" disabled={!!busy} onClick={() => choose(v.version)}>Use this version</button>}
              </li>
            ))}
          </ul>
        </>
      )}

      <p role="status">{busy === 'plan' ? progress || 'Reading your library…' : done}</p>
      {error && <p className="error" role="alert">{error}</p>}
      <div className="actions">
        {plan
          ? <button type="button" className="quiet" disabled={!!busy} onClick={() => setPlan(null)}>{plan.nothing_new ? 'Back' : 'Don’t update'}</button>
          : <button type="button" className="quiet" disabled={!!busy} onClick={onClose}>Close</button>}
        {!plan && <button type="button" className="main" disabled={!!busy || disabled || !chosen.length} onClick={check}>{busy === 'plan' ? 'Checking…' : 'Check for updates'}</button>}
        {plan && !plan.nothing_new && <button type="button" className="main" disabled={!!busy} onClick={save}>Save as version {plan.version}</button>}
      </div>
    </Dialog>
  )
}

function Plan({ plan }) {
  const { before, after } = plan
  if (plan.nothing_new) return <p><strong>Nothing new to learn.</strong> Your cues in these playlists haven’t changed since version {before.version}.</p>
  return (
    <div className="plan">
      <h3>What version {plan.version} would change</h3>
      <p>Nothing is saved yet.{before && ` Version ${before.version} stays, so you can go back to it.`}</p>
      <ul>
        <li>Learns from {plural(plan.songs, 'song')}{before && `. Version ${before.version} used ${before.songs}`}.</li>
        {before && plan.new.length > 0 && <Songs count={plan.new.length} what="new" titles={plan.new} />}
        {plan.changed.length > 0 && <Songs count={plan.changed.length} what="with cues you changed" titles={plan.changed} />}
        {plan.gone > 0 && <li>{plural(plan.gone, 'song')} no longer counted: taken out of these playlists, or cued by AutoCues since.</li>}
        <li>{plan.moved ? `Suggestions change on ${plural(plan.moved, 'song')} in the open playlist.` : 'Suggestions in the open playlist stay the same.'} Songs you’ve saved or edited keep their cues.</li>
      </ul>
      <table>
        <thead><tr><th scope="col">Your style</th>{before && <th scope="col">Version {before.version}</th>}<th scope="col">Version {plan.version}</th></tr></thead>
        <tbody>
          {HABITS.map(([key, label, show]) => <Row key={key} label={label} before={before && show(before[key])} after={show(after[key])} />)}
          {COLOR_ROWS.map(([key, label]) => <Row key={key} label={label} before={before && colorName(before.colors[key])} after={colorName(after.colors[key])} />)}
        </tbody>
      </table>
    </div>
  )
}

const Row = ({ label, before, after }) => (
  <tr className={before !== null && before !== after ? 'differs' : ''}>
    <th scope="row">{label}</th>{before !== null && <td>{before}</td>}<td>{after}</td>
  </tr>
)

const Songs = ({ count, what, titles }) => (
  <li><details><summary>{plural(count, 'song')} {what}</summary><ul>{titles.map((title, i) => <li key={i}>{title}</li>)}</ul></details></li>
)
