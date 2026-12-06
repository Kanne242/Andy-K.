"""Lokaler Webserver: liefert die Oberfläche und eine JSON-Schnittstelle.

Läuft nur auf diesem Rechner (127.0.0.1), braucht kein Internet.
"""

import json
import sys
import threading
import webbrowser
from http import HTTPStatus
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlparse

from . import __version__
from .analysis import analyze, compare, load_log
from .elm327 import ElmError
from .session import Session, list_ports


def base_dir() -> Path:
    if getattr(sys, "frozen", False):  # als .exe / .app gebaut
        return Path(getattr(sys, "_MEIPASS", Path(sys.executable).parent))
    return Path(__file__).resolve().parent.parent


def data_dir() -> Path:
    home = Path.home() / "AK Performance Lab"
    home.mkdir(parents=True, exist_ok=True)
    return home


WEB = base_dir() / "web"
SESSION = Session(data_dir() / "Aufzeichnungen")


def _log_path(name: str) -> Path:
    path = (SESSION.log_dir / Path(name).name).resolve()
    if path.parent != SESSION.log_dir.resolve() or path.suffix != ".csv" or not path.exists():
        raise FileNotFoundError(name)
    return path


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(WEB), **kwargs)

    def log_message(self, *args):
        pass

    def _json(self, data, status=HTTPStatus.OK):
        body = json.dumps(data, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def _body(self) -> dict:
        length = int(self.headers.get("Content-Length") or 0)
        if not length:
            return {}
        return json.loads(self.rfile.read(length) or b"{}")

    def do_GET(self):
        url = urlparse(self.path)
        q = {k: v[0] for k, v in parse_qs(url.query).items()}
        try:
            if url.path == "/api/ports":
                return self._json({"ports": list_ports(), "version": __version__})
            if url.path == "/api/state":
                return self._json(SESSION.snapshot(float(q.get("since", 0))))
            if url.path == "/api/dtc":
                return self._json(SESSION.exclusive(lambda o: o.read_dtcs()))
            if url.path == "/api/readiness":
                return self._json(SESSION.exclusive(lambda o: o.readiness()))
            if url.path == "/api/logs":
                files = sorted(SESSION.log_dir.glob("*.csv"), reverse=True)
                return self._json({"folder": str(SESSION.log_dir), "logs": [
                    {"name": f.name, "size": f.stat().st_size} for f in files]})
            if url.path == "/api/analyze":
                log = load_log(_log_path(q.get("file", "")))
                result = analyze(log)
                result["series"] = {k: v for k, v in log["data"].items()}
                result["labels"] = log["labels"]
                return self._json(result)
            if url.path == "/api/compare":
                return self._json(compare(load_log(_log_path(q.get("a", ""))),
                                          load_log(_log_path(q.get("b", "")))))
            if url.path == "/api/download":
                path = _log_path(q.get("file", ""))
                body = path.read_bytes()
                self.send_response(HTTPStatus.OK)
                self.send_header("Content-Type", "text/csv; charset=utf-8")
                self.send_header("Content-Disposition", f'attachment; filename="{path.name}"')
                self.send_header("Content-Length", str(len(body)))
                self.end_headers()
                self.wfile.write(body)
                return None
        except FileNotFoundError:
            return self._json({"error": "Datei nicht gefunden"}, HTTPStatus.NOT_FOUND)
        except ElmError as exc:
            return self._json({"error": str(exc)}, HTTPStatus.CONFLICT)
        if url.path.startswith("/api/"):
            return self._json({"error": "unbekannt"}, HTTPStatus.NOT_FOUND)
        return super().do_GET()

    def do_POST(self):
        url = urlparse(self.path)
        # Nur Anfragen von der eigenen Oberfläche annehmen
        origin = self.headers.get("Origin")
        if origin and urlparse(origin).hostname not in ("127.0.0.1", "localhost"):
            return self._json({"error": "verboten"}, HTTPStatus.FORBIDDEN)
        try:
            body = self._body()
            if url.path == "/api/connect":
                SESSION.connect(body.get("port", ""), int(body.get("baud") or 0))
                return self._json(SESSION.snapshot())
            if url.path == "/api/disconnect":
                SESSION.disconnect()
                return self._json(SESSION.snapshot())
            if url.path == "/api/dtc/clear":
                if not body.get("confirm"):
                    return self._json({"error": "Bestätigung fehlt"}, HTTPStatus.BAD_REQUEST)
                ok = SESSION.exclusive(lambda o: o.clear_dtcs())
                return self._json({"ok": ok})
            if url.path == "/api/watch":
                SESSION.watch = [str(p) for p in body.get("pids", [])]
                return self._json({"ok": True})
            if url.path == "/api/log/start":
                return self._json({"name": SESSION.start_log(body.get("label", ""))})
            if url.path == "/api/log/stop":
                return self._json({"name": SESSION.stop_log()})
            if url.path == "/api/log/delete":
                _log_path(body.get("file", "")).unlink()
                return self._json({"ok": True})
        except FileNotFoundError:
            return self._json({"error": "Datei nicht gefunden"}, HTTPStatus.NOT_FOUND)
        except ElmError as exc:
            return self._json({"error": str(exc)}, HTTPStatus.CONFLICT)
        except Exception as exc:  # noqa: BLE001
            return self._json({"error": str(exc)}, HTTPStatus.INTERNAL_SERVER_ERROR)
        return self._json({"error": "unbekannt"}, HTTPStatus.NOT_FOUND)


def main(argv=None) -> None:
    import argparse

    parser = argparse.ArgumentParser(description="AK PERFORMANCE//LAB")
    parser.add_argument("--port", type=int, default=8742)
    parser.add_argument("--no-browser", action="store_true")
    args = parser.parse_args(argv)

    url = f"http://127.0.0.1:{args.port}/"
    try:
        server = ThreadingHTTPServer(("127.0.0.1", args.port), Handler)
    except OSError:
        # Läuft schon (z. B. doppelt gestartet): einfach die Oberfläche öffnen
        print("AK PERFORMANCE//LAB läuft bereits. Öffne die Oberfläche ...")
        if not args.no_browser:
            webbrowser.open(url)
        return
    print("=" * 52)
    print(f"  AK PERFORMANCE//LAB  v{__version__}")
    print(f"  Oberfläche: {url}")
    print(f"  Aufzeichnungen: {SESSION.log_dir}")
    print("  Beenden: dieses Fenster schließen oder Strg+C")
    print("=" * 52)
    if not args.no_browser:
        threading.Timer(0.8, lambda: webbrowser.open(url)).start()
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        SESSION.disconnect()
        server.server_close()
