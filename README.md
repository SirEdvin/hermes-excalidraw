# Hermes Excalidraw · 0.4.0

Publish an Excalidraw drawing in a Hermes reply. Pan, zoom, expand and download it, or opt into editing and send a separate revision back to the agent. The viewer reads a **snapshot**, not a workspace path. Deleting or changing the source file does not change the message.

## Install on the gateway

Use Hermes Agent 1.1.2 or newer. For a fresh install:

```sh
hermes plugins install SirEdvin/hermes-excalidraw --enable
```

This selects the default branch. For the release commit append `--ref` followed by its full 40-character SHA. The compiled UI is included: decline the optional root Node build dependencies unless developing. For a named profile use `hermes -p NAME plugins install ...`. Restart the gateway when idle, then enable **Inline Excalidraw** under **Capabilities → Plugins** in Webapp and reload. Open a new chat. The `hermes-excalidraw:inline-excalidraw` skill and tools come with the plugin. If the tools are hidden, check the plugin toolset in `hermes tools`.

**Upgrading from 0.3.x:** `file=` cards no longer read files. Ask the agent to read the original with its normal file tools and republish it. Original files and previously returned copies are untouched. Do not mix package versions: back up manual installs outside `plugins/` before replacing them. Remove any separately installed 0.3.x skill link you created. A Git-managed installation can use `hermes plugins update hermes-excalidraw` after reviewing the new tool declarations. Refresh the UI and backend together.

For a manual ZIP install on a default profile, download both release assets, then:

```sh
sha256sum -c hermes-excalidraw-0.4.0.zip.sha256
unzip -n hermes-excalidraw-0.4.0.zip -d "${HERMES_HOME:-$HOME/.hermes}/plugins"
hermes plugins enable hermes-excalidraw
```

## Try it

Ask **Draw a browser talking to a gateway in Excalidraw, and let me edit it.** The agent passes the complete Excalidraw v2 JSON string to `excalidraw_publish`. `name` is only a download filename. The tool returns a random `id`, a ready-to-paste `directive` and, when available, a `media` line. The agent sends the returned directive as a separate paragraph. Examples (illustrative IDs only):

```text
::excalidraw{id="864db36a56092fd946628aa56c174ac8"}

::excalidraw{id="fe4e48168317530716af2d239a03098d" editable="true"}
```

Only an editable publication supports **Send back**. Adding the attribute to a read-only ID does not unlock it. Click outside a label to finish editing. **Download edit** exports the current canvas without saving on the gateway. **Send back** saves a new read-only revision linked to the original, then asks the owning chat to compare both IDs with `excalidraw_get`. No drawing JSON goes into that message. If submission fails after saving, give the displayed ID to the agent. A busy chat or draft can prevent submission. **Download before switching chats or reloading**: there is no autosave. The editor uses a normalized render copy; links, custom metadata and advanced bindings may not survive editing.

## Storage and access

Snapshots live in the serving profile's SDK data directory (`plugin-data/hermes-excalidraw/` on a standard install). Back it up with your profile. Each ID identifies an immutable record with an optional parent ID. There is no automatic expiration or remote drawing service. Deleting a chat does not delete its records. Removing a record breaks cards that reference it. Download important originals before cleanup or uninstall.

IDs are private references **within a profile**, not per-chat access controls. Anyone with access to that profile and the ID can retrieve that snapshot, including the original JSON and its metadata. Only publish content appropriate for the profile. Reads use authenticated profile RPC even for historical conversations; submitting a revision also requires a live authorized session and an editable parent. The plugin does not accept paths, list workspace files, inspect terminal settings or query the transcript. Existing files must be read by the agent under its normal permissions. Tool input and returned JSON can be present in agent context. Use `next_offset` as `offset` with `excalidraw_get` until null for larger scenes.

## Portable PNG previews

The optional renderer runs locally during publication, using Node, Playwright and Chromium. It renders the same offline bundle in a separate process and stores a PNG in the Hermes media cache. The interactive card does not depend on this step. With `preview=false` the tool skips rendering; if rendering fails it returns `preview_error` alongside the saved ID. Android-only replies can use the media line without a directive. Cache entries can expire independently of snapshots.

On the local gateway, use Node 22+ with npm, Chromium and the Hermes Python environment (including Pillow). Set up only the preview dependencies, in the intended profile:

```sh
home="${HERMES_HOME:-$HOME/.hermes}"
plugin="$home/plugins/hermes-excalidraw"
npm ci --prefix "$plugin/preview" --ignore-scripts --no-audit --no-fund
# If Chromium isn't already installed for Playwright:
"$plugin/preview/node_modules/.bin/playwright-core" install chromium --only-shell
```

Set `CHROMIUM` to a trusted installed browser executable or use Playwright's browser cache. The gateway must see the executable and Node on its own PATH.

## Reading a drawing

- The scene opens fitted. Scroll the conversation normally over the preview. Click, tap or focus **Explore drawing** and press Enter to engage it. Drag or use arrow keys to pan; wheel, pinch, or choose **−** / **+** to zoom. **Fit** restores the overview.
- **Expand** stays in the app. **Close** or Escape returns to the same region and restores focus. Escape inline or leaving the viewer releases navigation. The canvas follows light/dark mode and the available width.
- **Download original** saves the loaded filename and bytes, not a re-export. This includes any links or metadata stripped from the view. Treat unfamiliar originals as untrusted. Reopening reads the same snapshot. Use **Retry** after restoring missing data or resolving a connection issue.

## Scope and limits

Tested in the integrated gateway Webapp on Linux. Native Electron and Android are not certified. Use a private, trusted profile. The supplied drawing must fit in a single tool call. Model and transport limits can be lower than the scene limit. The viewer validates the scene again before passing a sanitized copy to the sandbox.

Supported: UTF-8 Excalidraw v2 JSON, up to 4 MiB and 2,000 elements. Basic shapes, labels, frames, lines, arrows, freehand strokes and up to 256 embedded static PNGs (4,096 pixels per axis, 16 megapixels total). Budgets: 100,000 points, 16,384 characters per label and 200,000 total, coordinates within ±1,000,000. The render copy normalizes fonts to local Nunito (Latin subset), line ends, pressure and image transforms; expect differences from the editor. No active links, external images, embedded sites, scripts or arbitrary saved app settings. The SDK's opaque sandbox receives data, never the original file or authentication details.

## Build and verify from source

Use Node 24, npm 11 and `python3` from a matching Hermes environment with the Hermes SDK, Pillow and gateway dependencies available. Set `HERMES_SOURCE` to the absolute Hermes checkout containing a built `apps/desktop/dist-webapp`. Use an existing Chromium via `CHROMIUM` or install the Playwright browser with `npx playwright install chromium` after `npm ci`.

```sh
npm ci --ignore-scripts --no-audit --no-fund
npm run build
npm test
npm run package
npm run e2e
unzip -l dist/hermes-excalidraw-0.4.0.zip
sha256sum dist/hermes-excalidraw-0.4.0.zip
hermes plugins validate . --require-sdk  # in a clean checkout, without node_modules or dist
git diff --check
```

After changing the UI, rebuild and run `npm run sync-runtime` to update the two generated files in Git. Review them before committing. `npm run package` refuses mismatches between the build and the Git runtime. The package command uses an explicit inventory and fixed ZIP timestamps. The build includes Excalidraw, React, local fonts and their third-party notices. The browser test creates its own temporary home, sessions and loopback gateway, never a running profile. See `docs/verification.md` in the source tree for coverage and reproduction details.
