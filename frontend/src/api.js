const token = document.querySelector('meta[name=autocues-token]').content

async function request(path, options = {}) {
  let response
  try {
    response = await fetch(path, { ...options, headers: { 'X-AutoCues-Token': token } })
  } catch {
    throw new Error('AutoCues has stopped. Double-click AutoCues.bat to start it again.')
  }
  if (!response.ok) {
    const problem = await response.json().catch(() => ({}))
    throw new Error(problem.error || 'Something went wrong.')
  }
  return response
}

const json = async (path, options) => (await request(path, options)).json()
const post = (path, body = {}) => json(path, { method: 'POST', body: JSON.stringify(body) })

export const getStatus = () => json('/api/status')
export const openPlaylist = (playlist) => post('/api/open', playlist ? { playlist } : {})
export const saveSettings = (settings) => post('/api/settings', settings)
export const writeCues = (tracks) => post('/api/write', { tracks })
export const quit = () => post('/api/quit')
/** Lets rekordbox start again when the page is closed. Works while it unloads. */
export const sayPageClosed = () => navigator.sendBeacon(`/api/closed?token=${encodeURIComponent(token)}`, '{}')
export const spreadOut = (tracks) => post('/api/spread', { tracks })
/** Four bytes a point: height (0 to 31), red, green, blue. */
export const getWaveform = async (id) =>
  new Uint8Array(await (await request(`/api/waveform/${id}`)).arrayBuffer())
export const getAudio = async (id, signal) =>
  (await request(`/api/audio/${id}`, { signal })).arrayBuffer()
