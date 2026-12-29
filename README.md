# Hermes Excalidraw · 0.3.1

Explore a workspace diagram **inside an assistant reply** in Hermes Webapp. Read-only by default. Opt into the built-in editor to return a new workspace copy to the same conversation, without a separate app or drawing service.

## Install from GitHub

On the **gateway machine** with Hermes Agent 1.1.2 or newer, run this in the intended profile:

```sh
hermes plugins install SirEdvin/hermes-excalidraw --enable
```

This installs the current default branch, not necessarily the latest release. For a reproducible install append `--ref` followed by the full 40-character release commit. For a named profile use `hermes -p NAME plugins install ...`. When migrating from a ZIP, first move the old `hermes-excalidraw` directory outside `plugins/` as a backup. Don't merge installations.

The repository includes the compiled UI, Python backend and `hermes-excalidraw:inline-excalidraw` skill. No build, Node, separate skill link or external drawing service is required for the interactive viewer or editor. PNG previews need the extra setup below. Install only trusted plugins: this code runs inside the gateway. It reads the owning session, transcript, terminal policy and referenced workspace drawing. **Send back** creates a sibling file. Optional PNG export starts a local browser and writes to the Hermes media cache. No API keys are required.

### Alternative: release ZIP

Verify `hermes-excalidraw-0.3.1.zip` against the release checksum. For the default profile:

```sh
sha256sum -c hermes-excalidraw-0.3.1.zip.sha256
unzip -n hermes-excalidraw-0.3.1.zip -d "${HERMES_HOME:-$HOME/.hermes}/plugins"
hermes plugins enable hermes-excalidraw
```

For upgrades back up the old package outside `plugins/` first. `unzip -n` skips existing files.

### Activate and test either installation

1. Restart that gateway normally. In Webapp open **Capabilities → Plugins**, rescan if necessary and enable the **Inline Excalidraw** UI. Reload the tab. The gateway must have the backend enabled as well; the UI alone cannot read files.
2. Copy the package's `examples/architecture.excalidraw` to `docs/architecture.excalidraw` in a new chat workspace. Ask **Show docs/architecture.excalidraw inline.** The included `skills/inline-excalidraw/SKILL.md` explains delivery. The assistant should emit this paragraph, without the fence, separated from surrounding text by blank lines:

   ```text
   ::excalidraw{file="docs/architecture.excalidraw"}
   ```

## Edit a copy and send it back

Ask for an editable drawing. The assistant must include this exact standalone paragraph in the owning chat, in this attribute order:

```text
::excalidraw{file="docs/architecture.excalidraw" editable="true"}
```

- Use the drawing tools directly, or **Expand** for more room. Click outside a text label to finish editing. **Download edit** exports the current drawing without writing to the workspace or contacting the agent.
- **Send back** saves a new `edited-<random>.excalidraw` beside the source, then submits a visible message asking the agent in this chat to compare the two files. The message references the files, not a JSON dump. The agent may read their contents. The original is never overwritten. The copy remains until you remove it. Only use this with trusted local workspaces.
- Finish any active turn and clear drafts first. A changed original or unavailable workspace may prevent saving. If submission fails after a save, share the displayed copy path manually. Submission means handoff to the composer, not a model response.
- **Download before switching chats or reloading.** Unsaved edits live in the frame and are lost on unmount. The editor uses the normalized scene described below, not a lossless Excalidraw importer. Grouped shapes and basic bound labels are supported; advanced bindings, links, libraries and custom metadata are not preserved. File drop, new image imports and external embeds are not supported. Use **Download original** for the exact source.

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

The helper honors `CHROMIUM` or the highest numbered installed Linux x64 Playwright headless shell in the user's browser cache. The enabled plugin registers its skill in new sessions. In a new local chat ask **Show docs/architecture.excalidraw inline.** The helper verifies the owning session, checks local terminal policy, reads only the workspace drawing, renders offline and rechecks the input before emitting a `MEDIA:` line. No server, public link or remote drawing storage is involved. If preview generation fails the viewer remains available.

## Rollback

To roll back, remove any skill link you added, turn off the UI, disable the backend with `hermes plugins disable hermes-excalidraw`, remove the installed package and restart. The directive remains text. Drawings stay in the workspace.

## Reading a drawing

- The scene opens fitted. Scroll the conversation normally over the preview. Click, tap or focus **Explore drawing** and press Enter to engage it. Drag or use arrow keys to pan; wheel, pinch, or choose **−** / **+** to zoom. **Fit** restores the overview.
- **Expand** stays in the app. **Close** or Escape returns to the same region and restores focus. Escape inline or leaving the viewer releases navigation. The canvas follows light/dark mode and the available width.
- **Download original** saves the loaded filename and bytes, not a re-export. This includes any links or metadata stripped from the view. Treat unfamiliar originals as untrusted. No autosave or polling. Reopening reads the **current** file, not a historical snapshot.
- If a file moved, is still being written, or the renderer cannot start, fix the file or installation and choose **Retry**. A valid blank drawing shows an empty state.

## Scope and limits

Tested with the gateway Webapp from Hermes `958a682d22fe` on Linux. The viewer also works when a LAN browser lacks `crypto.randomUUID`. Prefer HTTPS for remote access; plain HTTP does not encrypt your chat or drawings. Desktop shares the SDK path but native Electron is not certified. This is not a plugin for the retired dashboard or a standalone WebUI.

The gateway must have local POSIX access to a trusted session working directory. Send back additionally requires write permission in the source directory. Use a dedicated project, not a home or system directory. The reader relies on Hermes authentication and profile authorization, not a new multi-user ACL. It looks up the focused, unambiguous stored chat and the exact assistant paragraph in that profile's current transcript. It won't substitute the active working directory, reach a remote terminal filesystem, or follow links. Missing ownership, nonlocal backends, hidden chats and inherited history without an owning directive are unavailable. Use `/` separators, up to 512 characters, letters, digits, underscores, hyphens, internal spaces or dots. No hidden components, URLs, absolute names, symlinks or hard links.

The backend uses internal Hermes APIs for session ownership and terminal policy. These can change between releases and are reported by plugin validation. The reader requires the gateway's in-process plugin route and a **local** terminal policy. If the drawing is unavailable, check the owning profile's `.env`, `terminal.backend` in `config.yaml`, managed settings and the gateway's launch `TERMINAL_ENV`. Conflicting settings are rejected even when a local override would win. A separate plugin host cannot verify the gateway's policy; use an ordinary attachment there rather than weakening isolation.

Supported: UTF-8 Excalidraw v2 JSON, up to 4 MiB and 2,000 elements. Basic shapes, labels, frames, lines, arrows, freehand strokes and up to 256 embedded static PNGs (4,096 pixels per axis, 16 megapixels total). Budgets: 100,000 points, 16,384 characters per label and 200,000 total, coordinates within ±1,000,000. The render copy normalizes fonts to local Nunito (Latin subset), line ends, pressure and image transforms; expect differences from the editor. No active links, external images, embedded sites, scripts or arbitrary saved app settings. The SDK's opaque sandbox receives data, never the original file or authentication details.

## Build and verify from source

Use Node 24, npm 11 and `python3` from a matching Hermes environment with FastAPI and the gateway dependencies available. Set `HERMES_SOURCE` to the absolute Hermes checkout containing a built `apps/desktop/dist-webapp`. Use an existing Chromium via `CHROMIUM` or install the Playwright browser with `npx playwright install chromium` after `npm ci`.

```sh
npm ci --ignore-scripts --no-audit --no-fund
npm run build
npm test
npm run package
npm run e2e
unzip -l dist/hermes-excalidraw-0.3.1.zip
sha256sum dist/hermes-excalidraw-0.3.1.zip
openspec validate add-inline-viewer --type change --strict --no-interactive
git diff --check
```

After changing the UI, rebuild and run `npm run sync-runtime` to update the two generated files in Git. Review them before committing. `npm run package` refuses mismatches between the build and the Git runtime. The package command uses an explicit inventory and fixed ZIP timestamps. The build includes Excalidraw, React, local fonts and their third-party notices. The browser test creates its own temporary home, sessions and loopback gateway, never a running profile. See `docs/verification.md` in the source tree for coverage and reproduction details.
