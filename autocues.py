"""AutoCues: serves the React app and does the library work behind it.

Started by AutoCues.bat. Only this computer can reach it.
"""
import json
import mimetypes
import os
import secrets
import sys
import threading
import time
import traceback
import webbrowser
from concurrent.futures import ThreadPoolExecutor
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, unquote, urlsplit
from urllib.request import urlopen

import library
from lock import RekordboxLock
from settings import Stop, load_settings, save_settings

APP = Path(__file__).resolve().parent / "frontend" / "dist"
PORT = 8377
PAGE_GONE = 90  # seconds without a word from the page (hidden tabs check in once a minute)
TOKEN = secrets.token_urlsafe(24)  # keeps other websites from calling the API
TYPES = {".js": "text/javascript", ".css": "text/css", ".html": "text/html; charset=utf-8",
         ".svg": "image/svg+xml", ".woff2": "font/woff2"}


class App:
    def __init__(self):
        self.playlist = library.Playlist()
        self.backup = None
        self.lock = RekordboxLock()
        self.last_seen = time.monotonic()
        # One worker, so two library actions can never overlap
        self.worker = ThreadPoolExecutor(max_workers=1)

    def run(self, action, body):
        return self.worker.submit(action, body).result()

    def status(self):
        """Every open page asks for this about once a second."""
        self.last_seen = time.monotonic()
        held, running = self.lock.hold(), library.rekordbox_processes()
        return {"locked": held and not running, "running": running}

    def page_closed(self, body):
        # Runs on the worker, so it waits for any writing to finish
        self.lock.release()
        return {}

    def release_when_page_is_gone(self):
        while True:
            time.sleep(5)
            if time.monotonic() - self.last_seen > PAGE_GONE:
                self.run(self.page_closed, {})

    def open(self, body):
        self.lock.hold()
        library.require_rekordbox_closed()
        settings = load_settings()
        if self.backup is None:
            self.backup = library.back_up()
            print(f"Backup saved: Backups/{self.backup['name']}", flush=True)
        if "playlist" in body:
            settings = save_settings({**settings, "playlist": body["playlist"]})
        names, problem = self.playlist.load(settings["playlist"], settings["loop_bars"])
        return {
            "settings": settings,
            "playlists": names,
            "problem": problem,
            "tracks": list(self.playlist.tracks.values()),
            "backup": self.backup,
        }

    def save_settings(self, body):
        # The playlist only changes through open(), which loads it too
        return save_settings({**body, "playlist": load_settings()["playlist"]})

    def spread_out(self, body):
        return library.spread_out(self.playlist, body["tracks"], load_settings())

    def write(self, body):
        self.lock.hold()
        result = library.write(self.playlist, body["tracks"], load_settings())
        self.backup = result["backup"]
        print(f"Songs saved to rekordbox: {len(result['written'])}. "
              f"Backup from before: Backups/{self.backup['name']}", flush=True)
        return result


app = App()


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def allowed(self, query):
        token = self.headers.get("X-AutoCues-Token") or query.get("token", [""])[0]
        return secrets.compare_digest(token.encode(), TOKEN.encode())

    def do_GET(self):
        url = urlsplit(self.path)
        path, query = unquote(url.path), parse_qs(url.query)
        if self.headers.get("Host") != f"127.0.0.1:{self.server.server_port}":
            return self.send(403, b"")
        if not path.startswith("/api/"):
            return self.send_app_file(path)
        if not self.allowed(query):
            return self.send_json(403, {"error": "Reload this page."})
        if path == "/api/status":
            return self.send_json(200, app.status())
        kind, _, track_id = path.removeprefix("/api/").partition("/")
        if kind == "waveform" and track_id in app.playlist.waveforms:
            return self.send(200, app.playlist.waveforms[track_id], "application/octet-stream")
        if kind == "audio" and track_id in app.playlist.files:
            return self.send_audio(app.playlist.files[track_id])
        self.send_json(404, {"error": "Not found"})

    def do_POST(self):
        url = urlsplit(self.path)
        actions = {"/api/quit": app.page_closed, "/api/closed": app.page_closed, "/api/open": app.open, "/api/settings": app.save_settings, "/api/write": app.write,
                   "/api/spread": app.spread_out}
        action = actions.get(url.path)
        if self.headers.get("Host") != f"127.0.0.1:{self.server.server_port}" or not self.allowed(parse_qs(url.query)):
            return self.send_json(403, {"error": "Reload this page."})
        if action is None:
            return self.send_json(404, {"error": "Not found"})
        try:
            body = json.loads(self.rfile.read(int(self.headers.get("Content-Length", 0))) or b"{}")
            self.send_json(200, app.run(action, body))
            if url.path == "/api/quit":
                threading.Thread(target=self.server.shutdown).start()
        except Stop as e:
            self.send_json(409, {"error": str(e)})
        except ConnectionError:
            pass
        except Exception as e:
            traceback.print_exc()
            self.send_json(500, {"error": f"Something went wrong: {e}. Details are in the black window."})

    def send_app_file(self, path):
        file = (APP / path.lstrip("/")).resolve() if path != "/" else APP / "index.html"
        if not file.is_relative_to(APP) or not file.is_file():
            return self.send(404, b"Not found")
        data = file.read_bytes()
        if file.name == "index.html":
            data = data.replace(b"__AUTOCUES_TOKEN__", TOKEN.encode())
        self.send(200, data, TYPES.get(file.suffix, "application/octet-stream"))

    def send_audio(self, file):
        if not file.is_file():
            return self.send_json(404, {"error": "The music file isn't where rekordbox expects it."})
        self.send(200, file.read_bytes(), mimetypes.guess_type(file.name)[0] or "application/octet-stream")

    def send_json(self, status, data):
        self.send(status, json.dumps(data).encode(), "application/json")

    def send(self, status, data, content_type="text/plain"):
        try:
            self.send_response(status)
            self.send_header("Content-Type", content_type)
            self.send_header("Content-Length", str(len(data)))
            self.send_header("Cache-Control", "no-store")
            self.send_header("X-Frame-Options", "DENY")
            self.end_headers()
            self.wfile.write(data)
        except ConnectionError:
            pass  # the page moved on before the reply finished


class Server(ThreadingHTTPServer):
    daemon_threads = True
    # On Windows, reuse would let two copies share the port
    allow_reuse_address = os.name != "nt"


def already_running(url):
    try:
        with urlopen(url, timeout=2) as page:
            return b"autocues-token" in page.read()
    except OSError:
        return False


def main():
    if not (APP / "index.html").is_file():
        sys.exit("The app is missing from frontend/dist.")
    url = f"http://127.0.0.1:{PORT}/"
    try:
        server = Server(("127.0.0.1", PORT), Handler)
    except OSError:
        if already_running(url):
            print("AutoCues is already running. Opening it.")
            webbrowser.open(url)
            return
        server = Server(("127.0.0.1", 0), Handler)
        url = f"http://127.0.0.1:{server.server_port}/"
    print(f"AutoCues is open in your browser: {url}")
    print("Keep this window open while you use it. rekordbox can't start until you quit AutoCues.", flush=True)
    threading.Thread(target=app.release_when_page_is_gone, daemon=True).start()
    threading.Timer(0.3, webbrowser.open, [url]).start()
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    main()
