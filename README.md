# AutoCues

Set hot cues and memory cues for a whole rekordbox playlist from one screen.

AutoCues suggests up to eight cues per song, the way you'd place them or the way
djcues does. It lets you hear and move them, and saves
them to your rekordbox library. It backs up the library first, every time.

**This project is based on [djcues](https://github.com/mcroydon/djcues) by Matt
Croydon.** djcues supplies the eight-cue system, picks the first spot for each cue
from rekordbox's phrases, and writes the cues to the library. AutoCues adds the
editor, the backups and the safety checks around it.

![AutoCues with a song open: waveforms on top, eight colored pads below](docs/screenshot.png)

## What you need

- Windows
- rekordbox 7 (built and checked with 7.2.19), with **Phrase** turned on when you analyze songs
- [uv](https://docs.astral.sh/uv/), which installs the right Python and packages for you

You don't need Node unless you want to change the frontend.

## Start it

1. Put the songs you want to cue in a rekordbox playlist.
2. Close rekordbox.
3. Double-click `AutoCues.bat`. The first start downloads what it needs.
4. Pick your playlist at the top of the page.

## Use it

1. Open a song. Hit a pad, or press **1** to **8**, to hear its cue.
2. Move any cue that's off: drag its flag, or use the arrow keys.
3. Press **N** for the next song.
4. Click **Save to rekordbox** when you're done.

What you see on screen is what gets saved. The [user guide](docs/USER_GUIDE.md)
covers the two profiles, every button, shortcut and setting, and how to restore a backup.

## How it keeps your library safe

- It won't start while rekordbox is open, and rekordbox can't open while AutoCues is in use.
- It backs up the library when it opens and again before every save, into `Backups`.
- If a backup fails, nothing else happens.
- Each save writes every song or none of them.
- It asks before replacing hot cues it didn't make, and keeps memory cues you added.

Backups are never deleted automatically, and each one is as big as your library
database. Clear out old ones when you no longer need them.

## More

- [User guide](docs/USER_GUIDE.md)
- [How it works](docs/HOW_IT_WORKS.md): how cues are chosen, how the code fits together, known limits
- [Roadmap](docs/ROADMAP.md): what's next
- [CLAUDE.md](CLAUDE.md): start here if you're an AI working on the code

## Credits

- [djcues](https://github.com/mcroydon/djcues) by Matt Croydon (BSD-3-Clause), which this project is based on
- [pyrekordbox](https://github.com/dylanljones/pyrekordbox) by Dylan Jones, which reads and writes the rekordbox library

AutoCues isn't connected with AlphaTheta or rekordbox.
