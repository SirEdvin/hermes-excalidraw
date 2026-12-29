# Design

## Context

The primary use case is a browser talking to a Hermes gateway on a different machine. A native file picker or a pathname on the reader's machine cannot deliver the agent's file. The reference host is Hermes Agent `958a682d22fe`. See the Desktop Plugin SDK sections on transcript directives, sandboxed frames and plugin backends, plus the host's `apps/desktop/src/components/assistant-ui/inline-preview-directive.tsx` for ownership semantics. Private host imports are not a plugin API.

## Goals / Non-Goals

Deliver the first interactive view with the real Excalidraw runtime, no Hermes patch, no standing service and no network dependency beyond Hermes itself. No separate editor pane, document database, autosave, cloud token, remote diagram ID or outbound prompt. A static export is not a successful fallback for interaction.

## Decisions

1. **Address the message, not a new pane.** Register `excalidraw` via `TRANSCRIPT_DIRECTIVE_AREA`. The renderer receives attrs, streaming and sessionId. A packaged agent instruction teaches the exact standalone syntax and provides ordinary attachment guidance for unsupported clients. Do not claim arbitrary `MEDIA:` files. A generated HTML page per drawing would duplicate the runtime and complicate updates.
2. **Prove the file boundary first.** Test the installed SDK against a real Webapp session before polishing the viewer. Use a documented host read only if it can bind the originating session, backend, profile and canonical workspace. `ctx.files` alone is desktop-local. Otherwise ship a minimal authenticated, read-only `ctx.rest` backend in the plugin, resolving trusted session metadata server-side. Require the caller's access to that session; never accept a root from model output, use global active cwd as a fallback, or expose a general file endpoint. Deny ambiguous ownership. Reject absolute paths, traversal, hidden/protected files, symlinks and non-regular files using safe descriptor-based traversal or equivalent host checks. If neither route provides that boundary, stop and document the missing host contract.
3. **Bundle once, render lazily.** Build a small host ESM entry, with only host-supported imports. Bundle pinned `@excalidraw/excalidraw`, its own React runtime, styles and required fonts as an offline guest for SDK `SandboxedFrame`. Test actual loader limits and browser guest policy early. If needed, deliver the guest via the plugin's authenticated asset route instead of folding it into the entry. No remote CDN, permission widening or native-only bridge. Scope messages to the current frame window, typed messages and per-instance nonce; pass data, never interpolated HTML. Deny external loads in the guest. Keep the download action in the trusted host wrapper.
4. **Separate the snapshot from the view.** Bound the read before parsing (initial ceiling 4 MiB UTF-8 JSON, 2,000 elements, or a smaller documented host limit); reject truncated data and bound decoded image dimensions. Allow ordinary scene elements and safe embedded raster data only. Strip active links, embeds and arbitrary app state from the render copy. Preserve the validated original bytes for explicit download. Use `viewModeEnabled`, prevent editing/import actions and disable global shortcuts. Cancel stale reads and dispose frames/listeners on unmount; never persist scene data in plugin storage.
5. **Leave the thread in control.** Show the fitted canvas immediately. Click/tap or keyboard activation engages navigation. Escape or focus leaving the viewer releases it. Use a host overlay for expansion rather than requesting fullscreen privileges inside a sandbox; preserve the viewport and return focus. React to host theme and container sizes without resetting the reader's position. Use accessible native controls.

## Risks / Trade-offs

- Bundle size, fonts or content policy prevent rendering → require a packaged-plugin smoke test in an isolated real Webapp with outbound traffic blocked; a standalone demo alone does not count.
- Browser and Desktop differ → share the host adapter, record versions actually tested and distinguish native smoke results from browser coverage. Never claim unsupported platforms.
- Reopening a chat reads the current workspace file, not a historical snapshot → document this and show a recoverable error if it has moved. No polling.

## Migration Plan

Publish a versioned ready-to-install ZIP, SHA-256 checksum, required third-party notices and clear instructions. Verify the archive in an isolated profile before release. No migration of old local editor state. Disable/remove the plugin and reload to roll back; the directive reverts to plain text and drawings remain untouched.
