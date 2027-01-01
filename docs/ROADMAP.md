# Roadmap

Last updated January 1, 2027. Nothing under "Next" has been built or approved yet.
Agree on the open questions with the owner first.

## Working today

Opening playlists, suggested cues, moving and nudging, loops, spread out, colors,
quantize, zoom, reset, undo, settings, backups, saving, blocking rekordbox, a log.
DJCues was used for real on a 272-song playlist.

Two profiles for hot and memory cues, and updating the Randy profile with versions.
Built January 1, 2027. The owner hasn't used it in rekordbox yet.

## Next: mark vocals

**Why:** the owner wants to see vocals coming on the XDJ-AZ, so two songs don't sing
over each other. The AZ doesn't show rekordbox's vocal line, but it does show memory
cues.

**Idea so far:** one memory cue where the main vocal starts and one where it stops,
in two colors used for nothing else, placed exactly on the vocal and not 16 bars early.

1. Read `PVDI` (see `REKORDBOX_DATA.md`) and turn it into vocal sections. Ignore short
   bursts and join small gaps.
2. Show the sections on both waveforms, so they can be checked by ear.
3. Label songs: has vocals, no vocals, or not analyzed for vocals.
4. Suggest the two cues. They should move, snap and save like any other cue.
5. Make room. A song holds 10 memory cues and a profile uses up to 8, so there's space for
   two. With DJCues, leaving out the ones for the first beat and both loops would free
   three, since they sit on the same spot as their hot cues.

**Ask the owner first**

- Which two colors can he tell apart at a glance on the AZ?
- One pair per song, or a pair for each vocal section?
- What's the shortest vocal worth marking? Two bars was suggested.
- Is it all right to drop the three duplicate memory cues?
- Should vocals also decide where Buildup goes, the way djcues does on a Mac?

## Smaller ideas

None of these has been asked for, unless it says so.

- Switch the profile on a whole playlist at once.
- Let the Randy profile learn from suggestions he corrected in AutoCues.
- If he starts adding his own memory cues, such as vocals, those songs stop counting
  for learning. The rule in `library.his_cues` would need to change.
- Automated tests. See `TESTING.md`.
- Find drops in the first 20% of a song. djcues ignores them.
- Warn when a song's phrases don't match its beat grid.
- Open big playlists faster. 272 songs took almost two minutes.
- A way to clear out old backups. There's one for every start and every save.

## Known limits

Listed in `HOW_IT_WORKS.md`.
