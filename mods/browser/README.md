# Browser

A real Chrome page in a Herdr pane, drawn by a mod instead of the terminal graphics protocol.

Herdr's terminals only accept inline kitty images, so `terminal-browser` has to push every frame through the terminal as text, which makes scrolling lag. This mod talks to a headless Chrome over the DevTools protocol instead. Chrome streams the page as JPEG frames (`Page.startScreencast`), the mod writes each one under `data/browser/<id>/` and shows it with `image()`, and mouse, scroll and keys go back as `Input.dispatch*` events. The newest two frames are stacked so a frame that is still loading never flashes blank.

## Use

```sh
herdr-browser open localhost:3000            # split right of the terminal you ran it in
herdr-browser open ./report.html --split down
herdr-browser open github.com --tab          # a new Herdr tab
herdr-browser ls                             # * marks browsers in your current Herdr tab
herdr-browser action -- snapshot             # agent-browser commands against that pane
herdr-browser action -- click @e3
herdr-browser action --browser <id> -- eval "document.title"
```

`herdr-browser` is a symlink in `~/.local/bin` to `mods/browser/herdr-browser`. `action` runs agent-browser (from `PATH`, `HERDR_BROWSER_AGENT`, or the copy inside the terminal-browser cask) with the pane's DevTools port, then selects the exact Chrome tab the pane shows. `connect`, `disconnect`, `close`, `--cdp` and `--session` are managed for you.

In the pane: click, drag, scroll, type, right-click and the mouse back/forward buttons go to the page. Cmd+L focuses the address bar, Cmd+R reloads, Cmd+[ and Cmd+] go back and forward, Cmd+C/X/V copy, cut and paste through the system clipboard, and the usual Cmd/Alt text-editing chords work in fields. The address bar takes URLs, `localhost:3000`, a bare port, an absolute file path or a search.

## How it runs

- `chrome.py ensure` starts one shared headless Chrome (or reuses it) with its own profile in `~/.local/share/herdr-browser/profile`, so sign-ins persist between panes and restarts. It prefers Google Chrome, then Chromium, Canary, Brave and Edge; set `HERDR_BROWSER_CHROME` to choose another. Chrome runs at device scale 2, so frames are Retina-sharp.
- Each pane opens its own Chrome tab and records it in `data/browser/tabs/<id>.json` with a heartbeat every 5 seconds. Tabs whose heartbeat stops (a closed pane, a reload) are closed and their frames deleted by any live pane or the next `herdr-browser` call.
- Pages that open new windows load in the same pane. JavaScript dialogs are accepted automatically.

## Limits

- Chrome is headless, so some sites (Google sign-in, some bot checks) refuse it.
- A pane reopens at the URL it was opened with after Herdr restarts or the mod reloads.
- No IME composition, drag-and-drop of files, file pickers, downloads UI or DevTools window.
- The shared Chrome keeps running after the last pane closes. Stop it with `kill $(lsof -ti tcp:$(python3 chrome.py port | python3 -c 'import json,sys;print(json.load(sys.stdin)["port"])'))`.

## Checks

```sh
herdr-app check ~/.config/herdr-app/mods/browser
node --test ~/.config/herdr-app/mods/browser/*.test.mjs
```
