# Tasks

## 1. Prove the Webapp delivery path

- [ ] 1.1 Add a pinned build and lockfile, `src/plugin.tsx`, `src/guest.tsx` and `examples/architecture.excalidraw`. Load the built directive in an isolated real Hermes Webapp; prove the actual Excalidraw canvas with local fonts runs under the host sandbox and bundle limit. Record host revision and reproduction in `docs/verification.md`.
- [ ] 1.2 Prove a safe read of the originating workspace file with a browser client, not native filesystem APIs. Test two sessions with the same relative name and different data. If a documented scoped host read is insufficient, test the minimal authenticated plugin adapter from the design against the same criteria. Stop on unresolved scope or loading failures; do not substitute a static image.

## 2. Deliver a safe drawing

- [ ] 2.1 Write failing `tests/source` cases, then implement the source adapter and enforce session, profile and workspace ownership. Verify rejection of unauthorized reads, URLs, absolute paths, traversal, symlinks, wrong extensions and missing owner, and discard late results on a session change.
- [ ] 2.2 Cover bounded scene parsing in `tests/scene` before implementing `src/scene.ts`. Exercise valid shapes, labels, arrows, frames, strokes and a PNG, empty data, malformed and truncated JSON, limits and unsafe embeds. Confirm no third-party requests or execution, including from active links and frame messages.
- [ ] 2.3 Wire the standalone directive in `src/plugin.tsx`; test streaming, fenced text, normal prose, disabled plugin and remount. Document a copyable prompt and fallback in `skills/inline-excalidraw/SKILL.md`; use it to reproduce the example in a completed reply.

## 3. Explore the canvas

- [ ] 3.1 Implement the fitted, read-only viewer in `src/guest.tsx` and interaction controls in `src/viewer.tsx`. In `tests/e2e/viewer.spec.ts`, demonstrate viewport changes on drag, wheel, pinch and keyboard-accessible zoom controls, overview restoration on Fit and no edits from typing, paste or drop.
- [ ] 3.2 Implement engagement, expand/return and teardown. Browser-test that inactive scrolling moves the thread, Escape and Close restore focus and region, resize and theme changes are usable at 360 px and wide widths, and repeated mounts do not duplicate listeners or steal shortcuts.
- [ ] 3.3 Add original download, empty state, bounded error and retry. Compare downloaded bytes and filename with the fixture, verify the source is unchanged, and test missing then repaired files, startup failure and cleanup without stale scene leakage. Document supported limits and controls in `README.md`.

## 4. Package and verify the release candidate

- [ ] 4.1 Add a reproducible package command producing a ready-to-install `hermes-excalidraw-0.1.0.zip` with runtime assets, notices and install instructions. Document a clean locked build, test and package sequence, update README status, then run that sequence from scratch and inspect the ZIP for secrets, unrelated files and missing assets.
- [ ] 4.2 Install the ZIP in an isolated Hermes environment, not a live user profile. Run the full Webapp transcript journey including reopen, network isolation, original download and disable/reload. Check the shared Desktop path and report native test coverage separately. Record commands, versions, screenshots of the sample only and results in `docs/verification.md`. Run `openspec validate add-inline-viewer --type change --strict --no-interactive` and `git diff --check`.

## Workflow follow-up

- Independently review the tested PR and release only from the verified merged revision; publish the ZIP, SHA-256 checksum and release notes. Do not mark the release complete from a source-only archive.
