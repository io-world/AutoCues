# Decisions

What was chosen and why, so it isn't undone by accident. Add new ones at the top of
the right section, with the date.

## Safety

| Decision | Why |
|---|---|
| Back up when the app opens and again before every save | A bad save has to be reversible. Backups are never deleted automatically. |
| Won't start while rekordbox is open | Two programs writing the same library can damage it |
| Hold rekordbox's single-copy mutex so it can't open | Locking its `.exe` was tried first and failed: the file is in Program Files |
| Ask before replacing cues AutoCues didn't make | The first run replaced a hand-made cue |
| Memory cues added by hand are always kept | Saving used to erase them without asking |
| Python environment in `%LOCALAPPDATA%\AutoCues` | The project folder is in OneDrive, which would sync thousands of files |

## Profiles (January 1, 2027)

| Decision | Why |
|---|---|
| Two profiles, Randy and DJCues, for hot cues and memory cues separately | The owner wanted to mix them. Randy is the default. |
| Chosen one song at a time | His choice "for right now". A whole-playlist switch may come later. |
| One Randy profile for every genre | Learning from all his songs did better than learning each genre alone |
| Randy's memory cues sit right on his spots, not early | He never adds memory cues, so there was nothing to learn from. He asked for them to be based on how he places normal cues. |
| Randy fills pads left to right, with no fixed jobs | That's how he cues. 97% of his songs run A to H in order. |
| Fill all eight pads unless there's no good spot | His rule |
| Only learn from cues he placed himself | Otherwise it would learn from its own suggestions. Songs with memory cues don't count, because he never adds them. |
| Show the plan before updating, and keep every version | He asked for both |
| One list of every DJCues song, set to move to Randy | He wants his profile instead of DJCues on everything it cued. He still presses Save. In normal playlists a DJCues song stays as saved, so choosing DJCues on purpose sticks. |
| `Cue record.csv` is rewritten, and not committed | It documents who cued what. It has the whole library's song names in it. |

## Cues

| Decision | Why |
|---|---|
| Every cue gets its own spot, in order A to H | The owner wants every pad useful and readable left to right |
| Pads, loop length and memory cues are settings | The layout should change without editing code |
| DJCues memory cues for C to G sit 16 bars early | They're a warning to start mixing. The first beat and loops sit on the cue. |
| Our own loop placement | djcues puts both loops on top of other cues |
| Colors are chosen per cue, per song | Asked for as "if I move the cue, I want to change the color". Changing color automatically on a move was offered and not picked up. |

## Interface

| Decision | Why |
|---|---|
| The list filters don't affect saving | Save always covers every Ready song, so hiding songs can't leave any out by accident |
| No Apply button | Clicking Apply on every song was annoying. New songs start as Ready. |
| Quantize is on by default and snaps to bars | Snapping to beats put cues off the bar |
| Beat marks sit above and below the waveform, not on it | Drawn on top, they were hard to read |
| Song buttons by the title, cue buttons under the pads | The first layout made it unclear what each button acted on |

## Technical

| Decision | Why |
|---|---|
| Built on djcues | It already had the cue system and a working writer |
| Own server and React page instead of djcues' review page | That page couldn't be edited the way the owner wanted |
| `frontend/dist` is committed | Running the app shouldn't need Node |
| Song length comes from the waveform | rekordbox's own length is in whole seconds, which drew the waveform up to a second early |
| `PQT2` check loosened in `library.py` | pyrekordbox rejected whole songs over a field AutoCues doesn't use |
| Analysis files read once per song | A 175-song playlist took 57 seconds to open. It now takes about 20. |

## Hardware and other software

- **Stock XDJ-AZ firmware only.** No mods.
- **Vocals need cues to show on the AZ.** No official way to show rekordbox's vocal
  line on its screen was found, as of firmware 2.00 (October 2026). Cue color is
  what you can see while a song plays. A cue's comment only shows when you jump to it.
- **rekordbox stays the base.** djay Pro 6 was looked at in December 2026 as a
  replacement. AutoCues can't write to its library.
