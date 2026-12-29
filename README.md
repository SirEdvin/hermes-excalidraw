# Hermes Excalidraw · 0.2.0

Explore a workspace diagram **inside an assistant reply** in Hermes Webapp. The plugin displays a real read-only Excalidraw canvas. No separate editor, cloud account, file picker or diagram upload.

## Install the release ZIP

Use `hermes-excalidraw-0.2.0.zip`, not GitHub's source archive. Verify it against the release checksum. The package includes a Python reader and a bundled UI; install only trusted code. The interactive viewer alone needs no Node installation. For portable image previews also complete the setup below.

1. On the **gateway machine**, unpack into the intended profile's `plugins/` directory. For a default installation:

   ```sh
   unzip -n hermes-excalidraw-0.2.0.zip -d "${HERMES_HOME:-$HOME/.hermes}/plugins"
   hermes plugins enable hermes-excalidraw
   ```

   For upgrades, move the old `hermes-excalidraw` folder outside `plugins/` as a backup before extracting. `unzip -n` skips existing files. Check that `plugins/hermes-excalidraw/plugin.yaml` and `desktop/plugin.js` inside that package exist. For a named profile use its home and `hermes -p NAME plugins enable hermes-excalidraw`.
2. Restart that gateway normally. In Webapp open **Capabilities → Plugins**, rescan if necessary and enable the **Inline Excalidraw** UI. Reload the tab. The gateway must have the backend enabled as well; the UI alone cannot read files.
3. Copy the package's `examples/architecture.excalidraw` to `docs/architecture.excalidraw` in a new chat workspace. Ask **Show docs/architecture.excalidraw inline.** The included `skills/inline-excalidraw/SKILL.md` explains delivery. The assistant should emit this paragraph, without the fence, separated from surrounding text by blank lines:

   ```text
   ::excalidraw{file="docs/architecture.excalidraw"}
   ```

## Portable PNG previews

The included skill sends a standard Hermes image for a new drawing, independently of the Webapp viewer. A shared reply includes the live directive as well. A known Android-only or preview-only reply can omit the directive. This is an agent delivery step, not an Android plugin: raw directives and historical messages are not rewritten. Images are snapshots in the profile media cache and may expire; the original stays in the workspace.

On the local gateway, use Node 22+ with npm, Chromium and the Hermes Python environment (including Pillow). Set up only the preview dependencies, in the intended profile:

```sh
home="${HERMES_HOME:-$HOME/.hermes}"
plugin="$home/plugins/hermes-excalidraw"
npm ci --prefix "$plugin/preview" --ignore-scripts --no-audit --no-fund
# If Chromium isn't already installed for Playwright:
"$plugin/preview/node_modules/.bin/playwright-core" install chromium --only-shell
```

The helper honors `CHROMIUM` or a single existing Linux x64 Playwright headless shell in the user's browser cache. If `inline-excalidraw` isn't discoverable, link `skills/inline-excalidraw` from the plugin into the profile's `skills/` without replacing an existing entry. In a new local chat ask **Show docs/architecture.excalidraw inline.** The helper verifies the owning session, checks local terminal policy, reads only the workspace drawing, renders offline and rechecks the input before emitting a `MEDIA:` line. No server, public link or remote drawing storage is involved. If preview generation fails the viewer remains available.

## Rollback

To roll back, remove any skill link you added, turn off the UI, disable the backend with `hermes plugins disable hermes-excalidraw`, remove the installed package and restart. The directive remains text. Drawings stay in the workspace.

## Reading a drawing

- The scene opens fitted. Scroll the conversation normally over the preview. Click, tap or focus **Explore drawing** and press Enter to engage it. Drag or use arrow keys to pan; wheel, pinch, or choose **−** / **+** to zoom. **Fit** restores the overview.
- **Expand** stays in the app. **Close** or Escape returns to the same region and restores focus. Escape inline or leaving the viewer releases navigation. The canvas follows light/dark mode and the available width.
- **Download original** saves the loaded filename and bytes, not a re-export. This includes any links or metadata stripped from the view. Treat unfamiliar originals as untrusted. No editing, autosave, polling or plugin scene storage. Reopening reads the **current** file, not a historical snapshot.
- If a file moved, is still being written, or the renderer cannot start, fix the file or installation and choose **Retry**. A valid blank drawing shows an empty state.

## Scope and limits

Tested with the gateway Webapp from Hermes `958a682d22fe` on Linux. The viewer also works when a LAN browser lacks `crypto.randomUUID`. Prefer HTTPS for remote access; plain HTTP does not encrypt your chat or drawings. Desktop shares the SDK path but native Electron is not certified. This is not a plugin for the retired dashboard or a standalone WebUI.

The gateway must have local POSIX access to a trusted session working directory. Use a dedicated project, not a home or system directory. The reader relies on Hermes authentication and profile authorization, not a new multi-user ACL. It looks up the focused, unambiguous stored chat and the exact assistant paragraph in that profile's current transcript. It won't substitute the active working directory, reach a remote terminal filesystem, or follow links. Missing ownership, nonlocal backends, hidden chats and inherited history without an owning directive are unavailable. Use `/` separators, up to 512 characters, letters, digits, underscores, hyphens, internal spaces or dots. No hidden components, URLs, absolute names, symlinks or hard links.

The reader requires the gateway's in-process plugin route and a **local** terminal policy. If the drawing is unavailable, check the owning profile's `.env`, `terminal.backend` in `config.yaml`, managed settings and the gateway's launch `TERMINAL_ENV`. Conflicting settings are rejected even when a local override would win. A separate plugin host cannot verify the gateway's policy; use an ordinary attachment there rather than weakening isolation.

Supported: UTF-8 Excalidraw v2 JSON, up to 4 MiB and 2,000 elements. Basic shapes, labels, frames, lines, arrows, freehand strokes and up to 256 embedded static PNGs (4,096 pixels per axis, 16 megapixels total). Budgets: 100,000 points, 16,384 characters per label and 200,000 total, coordinates within ±1,000,000. The render copy normalizes fonts to local Nunito (Latin subset), line ends, pressure and image transforms; expect differences from the editor. No active links, external images, embedded sites, scripts or arbitrary saved app settings. The SDK's opaque sandbox receives data, never the original file or authentication details.

## Build and verify from source

Use Node 24, npm 11 and `python3` from a matching Hermes environment with FastAPI and the gateway dependencies available. Set `HERMES_SOURCE` to the absolute Hermes checkout containing a built `apps/desktop/dist-webapp`. Use an existing Chromium via `CHROMIUM` or install the Playwright browser with `npx playwright install chromium` after `npm ci`.

```sh
npm ci --ignore-scripts --no-audit --no-fund
npm run build
npm test
npm run package
npm run e2e
unzip -l dist/hermes-excalidraw-0.2.0.zip
sha256sum dist/hermes-excalidraw-0.2.0.zip
openspec validate add-inline-viewer --type change --strict --no-interactive
git diff --check
```

The package command uses an explicit inventory and fixed ZIP timestamps. The build includes Excalidraw, React, local fonts and their third-party notices. The browser test creates its own temporary home, sessions and loopback gateway, never a running profile. See `docs/verification.md` in the source tree for coverage and reproduction details.