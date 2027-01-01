# rekordbox data

What AutoCues knows about rekordbox's files, learned from rekordbox 7.2.19 on
Windows. None of it is officially documented, so check it again after a rekordbox
update.

## Where things are

| What | Where |
|---|---|
| Library | `%APPDATA%\Pioneer\rekordbox\master.db`, encrypted. pyrekordbox opens it. |
| Analysis files | `%APPDATA%\Pioneer\rekordbox\share` + the song's `AnalysisDataPath`. The same path ends in `.DAT`, `.EXT` or `.2EX`. |
| Backups | `Backups\<date_time>\master.db`. Cues and playlists, but no analysis files. |

Recent changes can still be in `master.db-wal`, so never copy only `master.db`.
Use `library.back_up()`.

## Cues (`DjmdCue`)

| Field | Meaning |
|---|---|
| `Kind` | 0 is a memory cue. Hot cues use djcues' `PAD_TO_KIND`. The numbers aren't 1 to 8 in a row. |
| `InMsec`, `OutMsec` | Start, and loop end. `OutMsec` is -1 when it isn't a loop. |
| `Comment` | The cue's name. AutoCues recognizes its own hot cues by it. |
| `ColorTableIndex` | Hot cue color. With a chosen color, `Color` is -1. |

Hot cue colors, by number: 1 blue, 5 sky blue, 9 cyan, 14 teal, 18 green,
22 bright green, 26 lime, 30 olive, 32 yellow, 38 orange, 42 red, 45 pink,
49 magenta, 56 purple, 60 violet, 62 indigo. Memory cues use a separate, smaller
set of colors.

Memory cue colors go in `Color`: 0 pink, 1 red, 2 orange, 3 yellow, 4 green, 5 aqua,
6 blue, 7 purple.

Pioneer players hold 10 memory cues per song. A profile uses up to 8.

djcues' `write_cues_for_track(..., overwrite=True)` deletes **every** cue on the song, so
`library.write` removes only ours first, then calls it without `overwrite`.

Some songs hold several copies of a pad, left by a library import in March 2025. The
newest is the one that counts. See `library.his_cues`.

## Analysis tags

| Tag | File | Holds | Used for |
|---|---|---|---|
| `PQTZ` | `.DAT` | Each beat: number in the bar (1 to 4), tempo, time | Beat grid, `first_bar_ms` |
| `PSSI` | `.EXT` | Phrases | First cue spots |
| `PWV5` | `.EXT` | Color waveform, 150 points a second | Drawing, loop matching, song length |
| `PQT2` | `.EXT` | Extra beat grid, often empty | Nothing |
| `PVDI` | `.2EX` | **Vocals** | Nothing yet |

### Vocals (`PVDI`)

Checked January 1, 2027: 266 of 272 songs in `--AutoQue` had it.

- 24-byte header, big-endian: tag, header length, total length, samples per frame
  (1024), sample rate (22050, stored in 2 bytes, then 2 more bytes), frame count.
- Then one byte per frame, from 0 (no vocal) to 4 (strongest).
- One frame is 1024 / 22050 seconds, about 46.4 ms.
- A song without the tag hasn't been analyzed for vocals. That's different from a
  song whose values are all 0.
- Songs without singing can still have a few low values, so don't treat any
  non-zero frame as a vocal.
- pyrekordbox 0.4.4 can't parse this tag, so read the bytes directly.
- djcues has code for it, but only looks where the Mac version keeps its files.
  On Windows it finds nothing, so Buildup ignores vocals.

To get vocal data: in rekordbox, tick **Vocal** under **Preferences > Analysis >
Track Analysis**, then right-click the songs and choose **Add New Analysis Data**.
Songs with Analysis Lock are skipped. To see it: **Preferences > View > Layout > Vocal**.

## Surprises

- The grid can start on beat 2, 3 or 4.
- Phrases can run past the end of the song. djcues then divides by zero, so
  `describe()` trims them.
- A song can have phrases that don't match its beat grid, usually after its BPM
  was changed. The suggestions will be wrong until it's analyzed again.
- Some songs have no BPM or no analysis files at all.
- Playlist names can repeat, and can start with dashes.
