"""Updating the Randy profile: learn, show what would change, and keep versions.

`plan` only reads. Nothing is saved until `save`, and no version is ever overwritten.
"""
import library
import style
from settings import Stop


class Learning:
    def __init__(self):
        self.candidate = None  # learned, waiting for a yes
        self.progress = ""

    def overview(self, playlists):
        """The saved versions, newest first, and where the profile learns from."""
        now = style.active()
        return {
            "active": now and now["version"],
            "playlists": playlists,
            "learned_from": now["learned_from"] if now else [],
            "versions": [
                {"version": p["version"], "made": p["made"], "songs": len(p["songs"]), "match": p["match"]}
                for p in reversed(style.versions())
            ],
        }

    def plan(self, playlists, open_playlist):
        """Learn from his cues as they are now, and say what would be different."""
        self.candidate = None
        if not playlists:
            raise Stop("Choose at least one playlist to learn from.")
        try:
            found = library.songs_he_cued(playlists, self._say)
            if len(found) < 20:
                raise Stop(f"Only {len(found)} songs there have at least {style.FEW} cues you placed yourself. It takes 20.")
            self._say("Learning your style")
            songs = [s["song"] for s in found]
            profile = style.learn(songs, round(style.check(songs, [s["group"] for s in found]), 3))
        finally:
            self.progress = ""
        profile = {
            "learned_from": sorted(playlists, key=str.lower), **profile,
            "songs": {s["id"]: s["mark"] for s in found},
        }

        old = style.active()
        before = old["songs"] if old else {}
        new = [s for s in found if s["id"] not in before]
        changed = [s for s in found if s["id"] in before and before[s["id"]] != s["mark"]]
        gone = len(set(before) - set(profile["songs"]))
        nothing = bool(old) and not (new or changed or gone)
        if not nothing:
            self.candidate = profile
        return {
            "version": max((p["version"] for p in style.versions()), default=0) + 1,
            "nothing_new": nothing,
            "songs": len(found),
            "new": [s["title"] for s in new],
            "changed": [s["title"] for s in changed],
            "gone": gone,
            "before": old and {"version": old["version"], "songs": len(before), "match": old["match"], **self._style(old)},
            "after": {"match": profile["match"], **self._style(profile)},
            "moved": self._moved(old, profile, open_playlist),
        }

    def save(self):
        if self.candidate is None:
            raise Stop("There's no update waiting. Check for updates again.")
        saved, self.candidate = style.save(self.candidate), None
        return saved

    def use(self, number):
        try:
            style.use(number)
        except ValueError as e:
            raise Stop(str(e)) from None
        self.candidate = None
        return style.active()

    def _say(self, text):
        self.progress = text

    @staticmethod
    def _style(profile):
        return {**profile["habits"], "colors": profile["colors"]}

    @staticmethod
    def _moved(old, new, playlist):
        """How many songs in the open playlist would get different suggestions."""
        if not old:
            return len(playlist.songs)
        return sum(set(style.suggest(old, s)) != set(style.suggest(new, s)) for s in playlist.songs.values())
