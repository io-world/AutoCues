# Testing

There are no automated tests in this repo yet. Until there are, check changes one
of these ways, and never against the real library.

## 1. Against a copy of the library (Windows)

This opens the configured playlist from the newest backup, using the real code. It
only reads the copy and rekordbox's analysis files. Save it as `check.py` in a
temporary folder, not in the project.

```python
import logging, os, shutil, sys, tempfile
from pathlib import Path

project = Path(sys.argv[1])
sys.path.insert(0, str(project))
sys.dont_write_bytecode = True
import library, settings

Real = library.Rekordbox6Database
newest = sorted((project / "Backups").iterdir())[-1]
with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as tmp:
    copy = shutil.copy2(newest / "master.db", tmp)
    share = Path(os.environ["APPDATA"]) / "Pioneer" / "rekordbox"
    library.Rekordbox6Database = lambda: Real(path=copy, db_dir=share)
    logging.basicConfig(level=logging.ERROR)
    playlist, config = library.Playlist(), settings.load_settings()
    name = sys.argv[2] if len(sys.argv) > 2 else config["playlist"]
    names, problem = playlist.load(name, config["loop_bars"])
    print(len(playlist.tracks), "songs opened, skipped:", playlist.skipped, "problem:", problem)
    for track in playlist.tracks.values():
        spots = [cue["ms"] for cue in track["suggested"].values()]
        assert all(0 <= ms <= track["duration_ms"] for ms in spots), track["title"]
```

Run it in PowerShell, from the project folder:

    & "$env:LOCALAPPDATA\AutoCues\venv\Scripts\python.exe" -X utf8 <path to>\check.py . "Playlist name"

Use a playlist of about 20 songs for a quick check. To check `plan()`, call it with a
choice like `{"id": "...", "cues": {"D": 60000}, "colors": {"D": 45}}`. **Don't call
`library.write()` or `back_up()` here**: `back_up()` adds a folder to the real `Backups`.

## 2. The whole app with a made-up library

This is how the page has been tested, on Linux with no rekordbox:

1. Create an encrypted `master.db` from pyrekordbox's own tables, with a few invented
   songs and playlists.
2. Point `Rekordbox6Database` at it before the app starts, and fake the phrases and waveform.
3. Copy the project somewhere temporary, start `autocues.py` there and drive the
   page with Playwright.
4. After a save, read the fake database back and compare the rows.

Include a song with no phrases, one with no BPM, one that fails to load, one with a
missing music file, one with hand-made cues and one AutoCues already cued.

## 3. What only the owner can check

Say so when handing over a change that touches one of these:

- How cues look in rekordbox, and on the XDJ-AZ after a USB export
- Audio playback and how a loop sounds
- rekordbox opening again after **Quit AutoCues**

## Always check after a change

- [ ] Cues stay in order A to H after spreading
- [ ] Saving, then reopening, shows **✓ Saved** with the same positions and colors
- [ ] Undo and reset still work
- [ ] No errors in the browser console or `autocues.log`
