"""Keep rekordbox from starting while AutoCues is in use.

rekordbox only allows one copy of itself. When it starts, it looks for a named
marker (a Windows mutex) and quits if another copy holds it. AutoCues holds that
marker, so rekordbox quits by itself before it opens the library. Nothing on
disk changes, and Windows removes the marker if AutoCues closes or crashes.

The name comes from rekordbox 7.2.19. If a later version changes it, rekordbox
will open, and the check for running programs still stops AutoCues from writing.
"""
import os
import threading

from library import rekordbox_processes

MARKERS = ("Global\\mixVibesAppLock_rekordbox", "Local\\mixVibesAppLock_rekordbox")


class RekordboxLock:
    def __init__(self):
        self.held = []
        self.guard = threading.Lock()

    def hold(self):
        """Block rekordbox if it's closed. Returns whether it's blocked now."""
        with self.guard:
            if not self.held:
                self.held = [m for m in map(take, MARKERS) if m]
                # Looked at after taking them, so rekordbox can't slip in between
                if len(self.held) < len(MARKERS) or rekordbox_processes():
                    self._let_go()
            return bool(self.held)

    def release(self):
        with self.guard:
            self._let_go()

    def _let_go(self):
        for marker in self.held:
            drop(marker)
        self.held = []


if os.name == "nt":
    import ctypes
    from ctypes import wintypes

    kernel32 = ctypes.WinDLL("kernel32", use_last_error=True)
    kernel32.CreateMutexW.argtypes = [wintypes.LPVOID, wintypes.BOOL, wintypes.LPCWSTR]
    kernel32.CreateMutexW.restype = wintypes.HANDLE
    kernel32.CloseHandle.argtypes = [wintypes.HANDLE]
    ALREADY_EXISTS = 183

    def take(name):
        """Create the marker, or return None if rekordbox already has it."""
        marker = kernel32.CreateMutexW(None, False, name)
        if marker and ctypes.get_last_error() == ALREADY_EXISTS:
            drop(marker)
            return None
        return marker

    def drop(marker):
        kernel32.CloseHandle(marker)
else:

    def take(name):
        return None

    def drop(marker):
        pass
