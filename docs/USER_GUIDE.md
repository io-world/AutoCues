# User guide

## Two profiles

Each song uses one profile for its hot cues and one for its memory cues. Pick them
above the waveform. You can mix them.

| | Randy (the default) | DJCues |
|---|---|---|
| **Hot cues** | Placed the way you place yours, from A to H, left to right. A pad stays empty when there's no good spot. | Each pad has a fixed job. See "The DJCues cues". |
| **Names** | Intro, Build 1, Drop 1, Break 1. `Drop 1 +16` is 16 bars after Drop 1. | First beat, Loop in, Buildup and so on |
| **Colors** | Red for drops, sky blue for breaks, pink for later in a drop, green for the rest | One for each job |
| **Loops** | None | B and H |
| **Memory cues** | Right on Randy's spots | 16 bars before the main cues |

- Small triangles on the waveforms show where the memory cues will go.
- If both profiles are the same, the memory cues follow the cues on screen. If not,
  they come from the other profile's own suggestions.
- Switching a song's hot cues keeps the changes you made, in case you switch back.
- Songs you've saved open with the profiles they were saved with.
- With Randy, moving a cue past another swaps their pads, so A to H stay in order.
  Names and colors follow.

## Updating the Randy profile

It learns from songs you cued yourself, in the playlists you choose. Songs with any
memory cues, or with cues AutoCues placed, don't count.

1. Click **Randy profile** at the top, then **Check for updates**. Reading your cues
   takes a minute or two.
2. See what would change: new songs, changed songs, and your habits side by side.
   Nothing is saved yet.
3. Click **Save as version 2**, or **Don't update**.

Every version is kept, and **Use this version** switches to any of them. That changes
the suggestions on songs you haven't saved or edited.

## Who cued what

`Cue record.csv` in the AutoCues folder lists every cued song in your library and who
placed its hot cues and memory cues:

| It says | Meaning |
|---|---|
| **You** | You placed them in rekordbox or on a player |
| **AutoCues (Randy)** | AutoCues placed them with your profile |
| **AutoCues (DJCues)** | AutoCues placed them with DJCues |

It also has the playlists each song is in and the date its last cue was added. Open it
in Excel or any spreadsheet. AutoCues rewrites it each time you open a playlist or
save, so don't keep notes in it. If it's open in Excel, close it first or it won't update.

## Move DJCues songs to your profile

At the top of the playlist menu, choose **All songs cued by DJCues**. It gathers them
from every playlist and shows them with the Randy profile for hot cues and memory cues.

- Click **Save to rekordbox** to replace the DJCues cues on all of them.
- To keep a song as it is, click **Ready** so it says **Left out**.
- Songs you cued yourself are never in this list.

## The DJCues cues

| Pad | Cue | What it marks |
|---|---|---|
| A | First beat | The start of the song |
| B | Loop in | A steady stretch before the drop, looped |
| C | Buildup | The lead-in to the drop |
| D | Drop | The first drop |
| E | Breakdown | The dip after the drop |
| F | Second drop | Where the energy comes back |
| G | Outro | Where to start mixing out |
| H | Loop out | A steady stretch near the end, looped |

Each song also gets matching memory cues. The ones for pads C to G sit 16 bars
early, as a warning.

**Best guess** on a pad means AutoCues is less sure about that spot.

## Labels in the song list

| Label | Meaning |
|---|---|
| **Ready** | Goes in on the next save. Click it to leave the song out. |
| **Left out** | Won't be saved. Click it to include the song. |
| **✓ Saved** | rekordbox already has these cues on these pads. |
| **No cues** | Nothing to save. Usually rekordbox hasn't analyzed the song's phrases. |

New songs start as **Ready**, so their suggested cues are saved even if you
don't open them. Songs with cues you made in rekordbox start as **Left out**.

### Show only some songs

The buttons above the list show one type at a time, with a count: **All**, **Ready**,
**Left out**, **Edited**, **Reviewed** and **Saved**. **No cues** appears when there are any.

- **Edited:** songs with changes you haven't saved.
- **Reviewed:** songs you opened and then moved on from, whether or not you changed
  them. Their titles are dimmed in the list. AutoCues remembers them between sessions.
  **Clear** starts over for the open playlist.

- **Next song** and **N** stay within the type you picked.
- The filter only changes what you see. **Save to rekordbox** still saves every Ready song.

### Make the list wider

Drag the line between the song list and the song. Double-click it to go back to the
usual width. AutoCues remembers it.

## Hearing and moving cues

| To do this | Do this |
|---|---|
| Play from a cue | Click its pad, or press **1** to **8** |
| Play or pause | **Space** |
| Jump somewhere | Click either waveform. It goes to the nearest bar. |
| Move a cue | Drag its flag. It snaps to bars, or to beats with **Shift**. |
| Nudge the chosen cue | **←** and **→** move it a bar, or a beat with **Shift** |
| Fill an empty pad | Click the pad, then **Place at playhead** |
| Change a cue's color | Pick its pad, then **Color** |
| Go back to the cues the song had before you changed it | **Undo changes** |
| Start over from AutoCues' suggestions | **Reset cues** |
| See every shortcut | **Shortcuts**, or press **?** |
| Open the next song | **N** or **Next song** |

## Quantize

**Quantize** is on every time AutoCues starts. Press **Q** or its switch
above the waveform to change it. It stays that way from song to song until you quit.

| | On | Off |
|---|---|---|
| Clicking a waveform | Nearest bar, or beat with **Shift** | Exactly where you click |
| Placing a cue at the playhead | Nearest bar | Exactly at the playhead |
| Dragging a cue | Nearest bar, or beat with **Shift** | Exactly where you drop it |
| Nudging a cue | A bar or a beat, landing on the beat | A bar or beat from where it is |

## Colors

Each cue type has a usual color, like red for the drop. **Color** changes it for
the cue you picked, on that song only. The color stays with the cue when you move
it, and goes into rekordbox when you save.

The choices are rekordbox's own 16 hot cue colors. They look a little lighter in
AutoCues, so the text on the pads stays readable. Memory cues keep their usual
colors. With Randy, a cue's usual color comes from what it marks, so it can change
when you move the cue. A color you picked stays.

## Zooming

- Scroll over the close-up, press **+** or **−**, or use the zoom buttons above it.
- Hold **Shift** and scroll to move sideways.
- The box on the whole-song waveform shows the part you're looking at.
- Red marks above and below the close-up show where each bar starts. White marks
  show the other beats. They come from rekordbox's beat grid, so if the red marks
  are on the wrong beat, fix the grid in rekordbox.

## Spread out cues

For songs on the DJCues profile. It gives every cue its own spot, in order from A to H, and fills empty pads.
The button appears when cues overlap, are out of order or are missing. Use it on
one song, or on all of them from the top of the list.

It can move cues you placed yourself if that's the only good way to keep the
order. **Undo changes** puts a song back.

## Saving

**Save to rekordbox** backs up your library, then replaces the hot cues and
AutoCues' own memory cues on every **Ready** song. If a song has cues AutoCues didn't make, it
lists them and asks first.

Memory cues you added in rekordbox stay. A song holds 10, so if you have more than two
of your own, AutoCues leaves out its last ones.

To check the result, click **Quit AutoCues** and open rekordbox. Then export to
your USB as usual.

## Settings

Settings are kept in `config.json`. Change them with the **Settings** button, or
edit the file while AutoCues is closed.

| Setting | Values | Starts as |
|---|---|---|
| `playlist` | The exact playlist name, including capitals | `--AutoQue` |
| `pads` | DJCues only. A cue for each pad from A to H, or `off` | The DJCues table |
| `loop_bars` | DJCues only. 1 to 64 | 4 |
| `memory_cues` | `true` or `false`, for both profiles | `true` |
| `memory_cue_bars_before` | DJCues only. 0 to 64 | 16 |

The cue names for `pads` are `first beat`, `loop in`, `buildup`, `drop`,
`breakdown`, `second drop`, `outro` and `loop out`.

Changing the pads marks saved songs as **Ready** again. Changing loops or memory
cues only affects songs you save afterward.

## Restore a backup

Each folder in `Backups` is named for the date and time it was made. It holds the
rekordbox database: tracks, playlists, cues and tags. It doesn't hold music files
or rekordbox's waveform and analysis files, which AutoCues never changes.

1. Quit AutoCues and rekordbox.
2. Open `%APPDATA%\Pioneer\rekordbox`.
3. Move `master.db` somewhere safe. If you see `master.db-wal` or `master.db-shm`, move those too.
4. Copy `master.db` and `masterPlaylists6.xml` in from the backup folder.
5. Open rekordbox.

Anything you changed in rekordbox after that backup will be gone.

## If something's wrong

| What you see | What to do |
|---|---|
| "Close rekordbox to start" won't go away | End `rekordbox` and `rekordboxAgent` in Task Manager |
| rekordbox won't open | Quit AutoCues, or close its tab and its black window |
| "There is no playlist named…" | Pick the playlist from the menu at the top |
| A song says **No cues** | Analyze it in rekordbox with Phrase turned on, or place cues yourself |
| "1 song couldn't be opened" | The rest of the playlist still works. Analyze that song again in rekordbox, then reopen AutoCues. |
| "Something went wrong" | Look at the end of `autocues.log` in the AutoCues folder |
| "The music file isn't where rekordbox expects it" | Relocate the file in rekordbox. You can still move cues. |
| "This browser can't play this file type" | You can still move cues by eye |
| Cues drift away from the beat | The song probably changes tempo. See [known limits](HOW_IT_WORKS.md#known-limits). |

Playback here can be a few hundredths of a second off from rekordbox on some
MP3s, so check exact timing there.
