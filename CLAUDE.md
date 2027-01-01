# AutoCues: instructions for AI sessions

A Windows app that suggests, edits and saves hot cues and memory cues for a
rekordbox playlist. Python server plus React page, started by `AutoCues.bat`.
It writes to the owner's only rekordbox library, so safety comes first.

## Read next

| File | When |
|---|---|
| `docs/ROADMAP.md` | Before starting a feature: what's next, known gaps, open questions |
| `docs/DECISIONS.md` | Before changing behavior: what was decided, and why |
| `docs/HOW_IT_WORKS.md` | Cue placement, file map, API, backups, the rekordbox lock |
| `docs/REKORDBOX_DATA.md` | Before reading or writing library or analysis data |
| `docs/TESTING.md` | Before running anything |
| `docs/USER_GUIDE.md` | What each button, label and setting does today |

## Rules that protect the library

1. Never write to the real library while developing. Work on a copy
   (`docs/TESTING.md`). Saving for real is the owner's click in the app.
2. Don't run the app on the owner's PC unless asked. Opening it takes a backup
   and blocks rekordbox.
3. Every write goes through `library.write()`. Keep all of it: rekordbox closed,
   backup first, version check, one transaction, read back and count.
4. Never delete or rewrite anything in `Backups/`. Never commit it, `*.db`,
   `autocues.log` or `Cue record.csv`.
5. Never edit rekordbox's analysis files (`.DAT`, `.EXT`, `.2EX`). Only read them.
6. Keep `pyrekordbox==0.4.4` and `djcues==0.1.0` pinned. 0.5.0 removed the `db6`
   module that djcues imports.

## How to work with the owner

- He's a DJ and product manager who reads code but doesn't want it explained line
  by line. Use plain words.
- Talk through a workflow or interface change before building it.
- If something is unclear, ask first, with all the questions in one list.
- Commit or push only when he says so. The repo is private.
- Say what was tested and what wasn't. Never imply the app was run on his PC if
  it wasn't.
- He plays from USB on an XDJ-AZ with stock firmware. Don't suggest modding it.

## Code conventions

- Small modules, few dependencies, standard library first. No database, no web
  framework.
- Only `library.py` touches rekordbox. `arrange.py` and `style.py` are pure math.
- Never edit or delete a file in `profiles/`. Changes go in as a new version, after the
  owner has seen the plan.
- Two profiles: `randy` and `djcues`. With `randy`, a letter is simply a pad, filled left
  to right. Who made a cue is read from its name, so keep the two sets of names apart.
- With `djcues`, cues are keyed by its letter (A first beat, B loop in, C buildup, D drop,
  E breakdown, F second drop, G outro, H loop out). The **pad** a cue sits on is a
  setting, so letter and pad can differ. Don't mix them up.
- Errors the person can fix are raised as `settings.Stop` with a message that says
  what to do. Anything else is logged and becomes "Something went wrong".
- One bad song must never stop a playlist from opening. Skip it and list it.
- Positions are milliseconds. Use `first_bar_ms` for bars and `first_beat_ms` for
  beats. Not every song's grid starts on beat 1.
- Comments explain why, not what.

## Interface conventions

- What's on screen is what gets saved. There is no Apply button.
- Labels: **Ready**, **Left out**, **✓ Saved**, **No cues**. Main button: **Save to rekordbox**.
- Quantize snaps to bars. **Shift** means beats.
- Cues run A to H from left to right. Spreading must keep that order.
- Plain, short, sentence-case text. Any new button needs a clear place and name.

## Changing the page

    cd frontend
    npm install
    npm run build
    npm run lint

Commit `frontend/dist` with the source, and remove the old `index-*` files from
`dist/assets`. Lint gives one accepted warning, about setting state in an effect
in `Editor.jsx`.

## Before calling a change done

- [ ] Checked the way `docs/TESTING.md` describes
- [ ] `frontend/dist` rebuilt, if anything in `frontend/src` changed
- [ ] `USER_GUIDE.md` updated for anything the person can see
- [ ] `HOW_IT_WORKS.md` and `REKORDBOX_DATA.md` updated for anything internal
- [ ] `ROADMAP.md` updated, and a line in `DECISIONS.md` for any real choice
