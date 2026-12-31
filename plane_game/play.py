"""Serves the game on this computer and opens it in the browser. Needs only Python.

    python play.py            http://localhost:8016/
    python play.py --port N   another port

Why not plain `python -m http.server`: on some Windows PCs the registry says that .js files are
text/plain, and browsers then refuse to run JavaScript modules. This sets the type itself.
Only this computer can open the page.
"""
import argparse
import functools
import re
import webbrowser
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path


class Handler(SimpleHTTPRequestHandler):
    extensions_map = {**SimpleHTTPRequestHandler.extensions_map,
                      ".js": "text/javascript", ".css": "text/css", ".html": "text/html"}

    def translate_path(self, path):  # /brand/ is shared with the rover game, one folder up
        name = path.split("?", 1)[0]
        if name.startswith("/brand/") and "/" not in name[7:] and name.endswith((".js", ".png", ".svg")):
            return str(Path(__file__).resolve().parents[1] / "brand" / name[7:])
        if re.fullmatch(r"/shared/[a-z]+\.js", name):  # graphics code, also shared
            return str(Path(__file__).resolve().parents[1] / name[1:])
        return super().translate_path(path)

    def end_headers(self):
        self.send_header("Cache-Control", "no-cache")  # after a git pull, never mix old and new files
        super().end_headers()


def main() -> None:
    parser = argparse.ArgumentParser(description="Play Zeus Dogfight in the browser")
    parser.add_argument("--port", type=int, default=8016)
    parser.add_argument("--no-browser", action="store_true", help="only serve, do not open the page")
    args = parser.parse_args()
    handler = functools.partial(Handler, directory=str(Path(__file__).resolve().parent))
    server = ThreadingHTTPServer(("127.0.0.1", args.port), handler)
    url = f"http://localhost:{args.port}/"
    print(f"Zeus Dogfight: {url}  (Ctrl+C stops it)")
    if not args.no_browser:
        webbrowser.open(url)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
