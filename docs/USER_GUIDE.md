# User guide

## The eight cues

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
colors.

## Zooming

- Scroll over the close-up, press **+** or **−**, or use the zoom buttons above it.
- Hold **Shift** and scroll to move sideways.
- The box on the whole-song waveform shows the part you're looking at.
- Red marks above and below the close-up show where each bar starts. White marks
  show the other beats. They come from rekordbox's beat grid, so if the red marks
  are on the wrong beat, fix the grid in rekordbox.

## Spread out cues

This gives every cue its own spot, in order from A to H, and fills empty pads.
The button appears when cues overlap, are out of order or are missing. Use it on
one song, or on all of them from the top of the list.

It can move cues you placed yourself if that's the only good way to keep the
order. **Undo changes** puts a song back.

## Saving

**Save to rekordbox** backs up your library, then replaces all the hot cues and
memory cues on every **Ready** song. If a song has cues AutoCues didn't make, it
lists them and asks first.

To check the result, click **Quit AutoCues** and open rekordbox. Then export to
your USB as usual.

## Settings

Settings are kept in `config.json`. Change them with the **Settings** button, or
edit the file while AutoCues is closed.

| Setting | Values | Starts as |
|---|---|---|
| `playlist` | The exact playlist name, including capitals | `--AutoQue` |
| `pads` | A cue for each pad from A to H, or `off` | The table at the top |
| `loop_bars` | 1 to 64 | 4 |
| `memory_cues` | `true` or `false` | `true` |
| `memory_cue_bars_before` | 0 to 64 | 16 |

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
