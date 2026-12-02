#!/usr/bin/env python3
import json
import os
from pathlib import Path
import shutil
import socket
import subprocess
import sys
import time

STATE = Path(os.environ.get('HERDR_BROWSER_HOME') or Path.home() / '.local' / 'share' / 'herdr-browser')
PROFILE = STATE / 'profile'
CANDIDATES = [
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Chromium.app/Contents/MacOS/Chromium',
    '/Applications/Google Chrome Canary.app/Contents/MacOS/Google Chrome Canary',
    '/Applications/Brave Browser.app/Contents/MacOS/Brave Browser',
    '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
]


def chrome_binary():
    override = os.environ.get('HERDR_BROWSER_CHROME')
    if override:
        return override
    for path in CANDIDATES:
        if Path(path).exists():
            return path
    for name in ('google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser'):
        found = shutil.which(name)
        if found:
            return found
    raise SystemExit(json.dumps({'error': 'No Chrome or Chromium was found. Set HERDR_BROWSER_CHROME to its executable.'}))


def active_port():
    try:
        lines = (PROFILE / 'DevToolsActivePort').read_text().split('\n')
        port, path = int(lines[0]), lines[1].strip()
    except (OSError, ValueError, IndexError):
        return None
    try:
        with socket.create_connection(('127.0.0.1', port), timeout=0.5):
            return {'port': port, 'browser': f'ws://127.0.0.1:{port}{path}'}
    except OSError:
        return None


def ensure():
    running = active_port()
    if running:
        return running
    PROFILE.mkdir(parents=True, exist_ok=True)
    (PROFILE / 'DevToolsActivePort').unlink(missing_ok=True)
    subprocess.Popen([
        chrome_binary(), '--headless=new', '--remote-debugging-port=0', '--remote-allow-origins=*',
        f'--user-data-dir={PROFILE}', '--no-first-run', '--no-default-browser-check',
        '--force-device-scale-factor=2', '--hide-scrollbars', '--mute-audio', '--disable-features=Translate', 'about:blank',
    ], stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, start_new_session=True)
    for _ in range(150):
        running = active_port()
        if running:
            return running
        time.sleep(0.1)
    raise SystemExit(json.dumps({'error': 'Chrome did not start its DevTools port.'}))


if __name__ == '__main__':
    command = sys.argv[1] if len(sys.argv) > 1 else 'ensure'
    if command == 'ensure':
        print(json.dumps(ensure()))
    elif command == 'port':
        print(json.dumps(active_port() or {'error': 'The Herdr browser is not running.'}))
    else:
        raise SystemExit(json.dumps({'error': f'Unknown command {command}'}))
