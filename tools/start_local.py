#!/usr/bin/env python3
"""Serve only the bundled workbench on a stable loopback origin."""
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import argparse
import functools
import urllib.request
import webbrowser

ROOT = Path(__file__).resolve().parents[1] / 'workbench' / 'dist'
MARKER = b'bns-hant-local-workbench-v1'
PORT = 8765

class Handler(SimpleHTTPRequestHandler):
    extensions_map = {**SimpleHTTPRequestHandler.extensions_map, '.js': 'text/javascript', '.css': 'text/css'}
    def end_headers(self):
        self.send_header('Cache-Control', 'no-store')
        self.send_header('X-Content-Type-Options', 'nosniff')
        super().end_headers()
    def do_GET(self):
        if self.path == '/__bns_workbench_status':
            self.send_response(200)
            self.send_header('Content-Type', 'text/plain; charset=utf-8')
            self.send_header('Content-Length', str(len(MARKER)))
            self.end_headers()
            self.wfile.write(MARKER)
            return
        super().do_GET()
    def list_directory(self, path):
        self.send_error(404)
        return None

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--no-browser', action='store_true')
    args = parser.parse_args()
    if not (ROOT / 'index.html').is_file():
        raise SystemExit('Missing workbench files. Extract the complete ZIP first.')
    address = f'http://127.0.0.1:{PORT}/'
    try:
        server = ThreadingHTTPServer(('127.0.0.1', PORT), functools.partial(Handler, directory=str(ROOT)))
    except OSError:
        try:
            with urllib.request.urlopen(address + '__bns_workbench_status', timeout=2) as reply:
                if reply.read(256) == MARKER:
                    if not args.no_browser:
                        webbrowser.open(address)
                    return
        except Exception:
            pass
        raise SystemExit('Port 8765 is already in use. Close the other program and try again.')
    print(f'Workbench running: {address}\nKeep this window open. Press Ctrl+C to stop.', flush=True)
    if not args.no_browser:
        webbrowser.open(address)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()

if __name__ == '__main__':
    main()
