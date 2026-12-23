# Side chat

Click **Side chat** in Herdr's top bar to open a temporary conversation about the active Claude Code, Codex or Pi terminal.

The panel follows the active conversation. Each native conversation ID has its own side-chat history, draft, and quoted passage, including conversations within the same space. Switching back restores that conversation's side chat. Starting another conversation in the same terminal creates a separate side chat. The source is checked again before a question is sent.

Select a passage in the terminal, then press **Cmd+Option+S** (Windows: **Ctrl+Alt+S**) to open the panel with that copied passage attached. Herdr's existing copy-on-selection mod puts the selection on the clipboard. Review or remove the quote before sending.

Type in the bottom composer and press **Enter** to send. **Shift+Enter** inserts a new line. Follow-up questions stay in the side chat. **+** discards that side chat and starts fresh from the terminal's current conversation. **×** hides the panel and keeps the side chat until Herdr closes.

The palette button in the panel header chooses an ASCII backdrop: Orbit, Dunes, Tide, Koi, Stars, Fireflies, Rain, Garden, Aurora, Cabin, Black hole or None. Herdr's background, text and accent colors stay unchanged. The Color toggle adds a scene palette to the artwork or switches it to monochrome. Color is on by default. Scene and Color choices are saved separately for each space. Backdrops always animate while visible. The picker previews every scene; arrow keys move between tiles and Enter applies one. Changing the backdrop keeps the current chat and draft.

The original procedural artwork takes inspiration from the ASCII, braille and dither styles in [Devault's library](https://devault.design/ascii-art-generator/library/) and the backdrops in [Claude's theme examples](https://github.com/anthropics/claude-plugins-official/tree/main/plugins/theme-examples). Transparent WebP clips play natively at 30 FPS, with gentle eight- to sixteen-second loops. Koi has orange and gold fish with bending bodies, moving fins, lily pads and a small water lily. Dunes has a gently moving striped sun and textured sand. Orbit, Dunes, Tide, Rain and Garden concentrate their detail along the bottom and bottom-right, leaving the upper area open. Stars has brighter twinkling stars and occasional shooting stars. Orbit adds a crescent moon and a more widely spaced star field. Fireflies replaces Ripples with drifting lights above meadow grass. Existing Ripples choices switch to Fireflies. Aurora has green-hemmed curtains whose rays fade to violet over snowy peaks, mirrored in a rippling lake. Cabin is a log cabin in the snow at night between snow-laden pines, firelight flickering in its windows and spilling onto the snow, smoke curling from the chimney and snow drifting down. Existing Campfire choices switch to Cabin. Black hole is ray traced from 18 degrees above the disk: each glyph fires nine light rays that bend around a Schwarzschild black hole, so the far side of the accretion disk arches over the shadow, a bright photon ring outlines the event horizon, the approaching side is Doppler-brightened, the inner disk laps the outer disk, and stars drifting behind the hole smear into arcs along the Einstein ring. Artwork scales to cover the panel without growing past its native size, and stays anchored to the bottom edge. In a wide panel the scene keeps its normal glyph size and leaves space at the sides. Both color and monochrome modes adapt their ink to the current Herdr background. No images or scripts are loaded from those sites.

The panel identifies the source session from Herdr's foreground process and the installed CLI's session metadata. It refuses ambiguous Codex task names rather than choosing the newest chat in the same folder. Use `/rename` in Codex if it asks for a unique name.

Pi has no built-in way to tell which session a process has open, so the side chat installs a small extension, `pi-extension/herdr-side-chat.ts`, into `~/.pi/agent/extensions/` the first time you use it on a Pi terminal. It records each interactive Pi process's session file in `~/.pi/agent/herdr-side-chat/<pid>.json`. Pi sessions that were already running need `/reload` (or a restart) once to load it. Wrappers that launch Pi as a child process, such as `pi-learn`, work because the side chat checks the terminal's whole process tree.

Codex uses an in-memory `thread/fork` through its app server. Claude uses `--resume --fork-session --no-session-persistence` with a streaming process that holds follow-ups in memory. Pi runs `pi --mode rpc --fork <session file>` with `--session-dir` pointed at a private temporary folder, which is deleted when the side chat closes. The original session file is never written. Both use the installed CLI's authentication. Side chats use the source provider's limits.

Both providers get instructions to use LaTeX for equations. Side chat renders `$...$` and `\(...\)` inline, and `$$...$$` and `\[...\]` as display equations once the reply finishes. Click an equation to copy its LaTeX. If a side chat was already running when this was installed, the **+** button starts one with the new instructions.

Conversation text stays in the panel and helper process memory. A private Unix socket carries messages locally on macOS and Linux. Windows uses an authenticated loopback connection and the installed native CLI executables. The panel does not write chat history to Herdr shared state or the main session. Helpers exit and remove their sockets when closed, or after three minutes without a heartbeat. Main terminal sessions keep running.

Math renders locally using the existing TFormula installation under `~/.local/share/herdr-tformula`. Herdr loads the temporary equation SVGs from its data folder. Resetting the side chat or closing Herdr clears them. Equations inside lists, tables or emphasis stay as text to preserve Markdown formatting. If the renderer is unavailable, equations stay in the message text.

Side chats answer from inherited context and can look things up with read-only tools. A short line beside the spinner shows what is running, such as "Reading main.js". They cannot edit files, and hooks are disabled.

| Agent | Tools | What keeps it read-only |
| --- | --- | --- |
| Claude Code | Read, Grep, Glob, WebSearch, WebFetch | No other tools are loaded, and MCP servers are off |
| Codex | Shell commands and web search | An operating system sandbox blocks writes and network access. Plugins, multi-agent features and every configured MCP server are off, and the side chat will not start if a server stays on |
| Pi | read, grep, find, ls, web_search | No other tools are loaded, and other extensions are off |

Files that usually hold secrets are blocked for all three: `.env` files, private keys, cloud and SSH folders, and CLI logins. The list is `SECRET_NAMES` and `SECRET_HOME` in `backend.py`. A secret stored in any other file can still be read, and a side chat can send text out through a web search, so treat the block as a safety net.

Codex support needs a version with permission profiles (tested with 0.170). Pi has no web search of its own, so `pi-extension/side-tools.ts` asks the session's model provider to run one. This works with Anthropic, OpenAI and Google models and uses the same login. The extension loads only in the side chat.

This version supports local Claude Code, Codex and Pi terminals. The helper requires `python3` on macOS and Linux or `python` on Windows. It does not yet attach to agents running on remote machines.

Validation:

```sh
herdr-app check ~/.config/herdr-app/mods/side-chat
python3 ~/.config/herdr-app/mods/side-chat/test_backend.py
node --test ~/.config/herdr-app/mods/side-chat/*.test.mjs
```

The generated assets are included, so playback needs no extra tools. To rebuild them, install `scripts/requirements.txt` into `~/.local/share/herdr-art-tools`, then run `python3 ~/.config/herdr-app/mods/side-chat/scripts/generate-backdrops.py`. Pass `--theme <id>` to rebuild one scene. The script uses Menlo on macOS and Consolas on Windows.
