# Proposal

## Why

An assistant can deliver a diagram larger than a chat bubble. Readers should be able to follow its arrows and read the labels without downloading a file, launching a separate editor or publishing a drawing online.

## What Changes

- Render a standalone `::excalidraw{file="docs/architecture.excalidraw"}` reply as a read-only, interactive Excalidraw canvas in the conversation, with browser-based Hermes Webapp as the primary target and the shared Desktop surface as the second target.
- Fit the scene initially. Support pan, zoom, fit, expand/return, theme changes and an explicit original-file download. Keep scrolling the chat easy when the canvas is not engaged.
- Keep each scene within the originating chat’s workspace and prevent remote embeds, uploads and edits. Surface safe, recoverable failures locally.
- Provide an agent instruction, example scene, tested installation package and verification steps for the first GitHub release.

## Capabilities

### New Capabilities

- `inline-excalidraw`: Deliver, explore and download a workspace drawing safely inside a Hermes message.

### Modified Capabilities

None.

## Impact

New standalone plugin, offline Excalidraw runtime, packaging and browser tests. No Hermes fork, external service, migration or dependency on an older editor. ExcaliDash IDs, write-back, collaboration, file watches and automatic interception of arbitrary attachments are outside this first change.
