# How it works

## The Randy profile

`style.py` learns where the owner puts cues, and `learning.py` handles updates and
versions. It doesn't use djcues.

1. **Describe.** Every bar gets 40 numbers: loudness and bass before and after, how
   much changes there, whether it's on an 8 or 16 bar line, how far it is from the two
   biggest rises, and rekordbox's phrase.
2. **Learn.** A logistic regression finds which of those go with his cues. Gaps
   between his cues are counted too.
3. **Suggest.** Up to eight bars that are likely and well spaced, at least 4 bars
   apart. A spot under 10% likely is left out.
4. **Name and color.** `names()` compares the 4 bars before and after each cue to call
   it a drop, break, build or later part. The name decides the color.

**How good is it?** Version 1 learned from 574 songs. Tested on songs left out of the
learning, it finds 63% of his cues on the exact bar. The DJCues suggestions find about
39%. Remixes of one song are always kept on the same side of that test.

**Versions** are `profiles/v1.json`, `v2.json` and so on. A file is never changed
once saved. `profiles/active.json` says which is in use. They hold the learned
numbers, playlist names and song IDs, but no song titles.

**Who made a cue** is read from its name, because nothing else is stored. djcues' names
mean DJCues, and names like `Drop 1 +16` mean Randy. Anything else is the owner's own.
So never reuse a djcues name in the Randy profile.

## The DJCues profile

### Choosing the cues

AutoCues doesn't analyze audio. It reads what rekordbox saved when it analyzed
the song: the beat grid, the phrases (Intro, Up, Down, Chorus, Outro, Verse) and
the color waveform.

**1. djcues picks first spots from the phrases.**

| Cue | Rule |
|---|---|
| First beat | The start of the beat grid |
| Buildup | The last Up or Verse before the drop |
| Drop | The first Chorus after 20% of the song |
| Breakdown | The first Down or Bridge after the drop |
| Second drop | Where energy returns after a dip |
| Outro | rekordbox's Outro |
| Loop in, Loop out | On top of the first beat and the outro |

**2. `arrange.py` spreads them out.** Possible spots are the phrase starts and
4-bar steps from the drop and the outro. Each spot has a cost for each cue:

- Staying put costs nothing. Moving costs more for the first beat and drop than for the others.
- Loops cost less where the music repeats and is loud enough to hear.
- Breakdowns cost less in quiet sections, and second drops in loud ones.
- Cues closer than 4 bars cost extra. Cues on the same spot aren't allowed.

It then finds the cheapest set of spots that runs A to H, looking at all the cues
together.

## The code

| File | Job |
|---|---|
| `AutoCues.bat` | Starts the app with uv. Keeps the Python environment in `%LOCALAPPDATA%\AutoCues`, outside OneDrive. |
| `autocues.py` | Local web server and API. Only this computer can reach it. |
| `library.py` | Everything that touches the library: checks, backups, reading, writing |
| `arrange.py` | Spreads cues out |
| `lock.py` | Keeps rekordbox from opening |
| `style.py` | The Randy profile: learning, suggesting, naming, version files |
| `learning.py` | Checks for profile updates, shows the plan, saves versions |
| `settings.py` | Reads, checks and saves `config.json` |
| `frontend/src` | The React app |
| `frontend/dist` | The built app that gets served. It's committed so nobody needs Node to run it. |

### API

Every call needs the token that the server puts in the page.

| Call | What it does |
|---|---|
| `GET /api/status` | Whether rekordbox is running or blocked. The page asks about once a second. |
| `POST /api/open` | Backs up once per run, then loads a playlist, or every DJCues song with `{"view": "djcues"}`. Updates `Cue record.csv`. |
| `POST /api/spread` | Returns new spots for cues. Writes nothing. |
| `POST /api/look` | Names, colors and memory cues for one song as it is on screen. Writes nothing. |
| `POST /api/profile/plan` | Learns from his cues and returns what would change. Saves nothing. |
| `POST /api/profile/save` | Keeps that as the next version and uses it |
| `POST /api/profile/use` | Switches to another version |
| `POST /api/settings` | Saves `config.json` |
| `POST /api/write` | Backs up, then writes cues |
| `POST /api/closed`, `POST /api/quit` | Lets rekordbox open again. `quit` also stops the server. |
| `GET /api/waveform/<id>`, `GET /api/audio/<id>` | Data for one song in the open playlist |

Errors go to `autocues.log`, along with playlists opened, backups and saves. It
starts over at 1 MB and keeps one older file. A song that can't be read is left
out of the list, so it can't stop the rest of the playlist from opening.

Library work runs on a single worker, so two actions can't overlap.

### Backups

A plain file copy can miss changes that rekordbox still holds in `master.db-wal`.
`library.back_up` uses SQLite's own backup function instead, checks the copy, and
only then moves it into `Backups`.

### Writing

All songs in a save share one transaction, so either every song is written or
none is. Before writing, AutoCues checks that each song's cues haven't changed
since the playlist was loaded. Afterward it reads them back and counts them.

### Blocking rekordbox

rekordbox allows one copy of itself. On startup it looks for a Windows mutex
named `mixVibesAppLock_rekordbox` and quits if another copy holds it. AutoCues
holds that mutex while its page is open. The name was found in rekordbox 7.2.19.
If a later version changes it, rekordbox will open, but AutoCues still notices
and refuses to write.

## Changing the frontend

```
cd frontend
npm install
npm run build
```

Refresh the page to see the new build. The API only works on the page that
AutoCues serves, so Vite's own dev server can't load songs.

Commit `frontend/dist` along with your changes.

## Pinned versions

`pyrekordbox` stays at 0.4.4. djcues 0.1.0 imports `pyrekordbox.db6`, which 0.5.0
removed.

## Known limits

- **The Randy profile knows his habits up to now.** About one cue in three will be somewhere he wouldn't put it.
- **DJCues depends on rekordbox's phrases.** A mislabeled phrase puts a cue in the wrong place.
- **An early drop can be missed.** djcues ignores any Chorus in the first 20% of the song.
- **Vocals are ignored on Windows.** djcues only looks for rekordbox's vocal data in its Mac location, so Buildup is often a best guess. The data is there: see [rekordbox data](REKORDBOX_DATA.md).
- **One tempo per song.** Cues drift on songs that change tempo.
- **Windows only**, because of the lock and the batch file.
- **No automated tests yet.** See [testing](TESTING.md).
