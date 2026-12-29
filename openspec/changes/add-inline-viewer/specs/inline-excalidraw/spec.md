# Inline Excalidraw

## Purpose

Let a reader explore a diagram delivered by an assistant without leaving the conversation or giving another service the file.

## ADDED Requirements

### Requirement: Render a drawing in its message
The plugin SHALL display a read-only interactive canvas in the originating assistant message for a completed standalone `::excalidraw{file="docs/architecture.excalidraw"}` directive referencing a valid workspace scene. The reader MUST NOT need a separate editor, file picker, manual import or external account.

#### Scenario: Open and revisit a drawing
- **WHEN** a reader opens or revisits a completed reply with a valid drawing in Hermes Webapp or compatible Desktop
- **THEN** the inline view initially fits all visible elements, including labels, connectors, frames and freehand strokes, and renders an embedded PNG in the sample scene
- **AND** ordinary prose and code examples stay unchanged

#### Scenario: Incomplete response
- **WHEN** a directive is still streaming or appears only in a fenced example
- **THEN** no drawing is loaded for it

### Requirement: Navigate without editing
Readers SHALL be able to drag to pan, zoom using wheel, pinch or labelled buttons, fit the scene, expand to the available viewport and return, without modifying elements, saving changes or capturing unrelated chat input.

#### Scenario: Follow a connector and return
- **WHEN** the reader activates the canvas, zooms toward a label, drags, expands and returns via Escape or Close
- **THEN** the same region remains in view in the original message, focus returns to the expand control, and Fit restores the overview
- **AND** typing, dropping or pasting cannot modify the drawing

#### Scenario: Scroll the thread and resize
- **WHEN** the pointer crosses an inactive canvas while scrolling, or the reader leaves interaction mode
- **THEN** the thread scrolls normally and chat shortcuts still work
- **AND** changing theme or narrowing the thread to 360 CSS pixels keeps the canvas and controls readable and inside the message

### Requirement: Keep drawings private and isolated
The plugin MUST restrict file access to permitted relative `.excalidraw` files within the owning session's workspace. The viewer MUST NOT make third-party requests, follow embedded links, run scene-supplied code, expose credentials, or write to the source. It MUST NOT display a scene from a different session or path.

#### Scenario: Reject an unsafe reference
- **WHEN** input is an absolute path, traversal, URL, symlink escape, non-scene extension or lacks an authorized owner
- **THEN** no unauthorized file contents are read or disclosed, and no outbound fetch is made

#### Scenario: Change active chat during a read
- **WHEN** two sessions reference identically named files and the active session changes while one response is pending
- **THEN** each view shows only its own drawing or a safe unavailable state, never the active chat's substitute

#### Scenario: Untrusted scene
- **WHEN** a scene contains an external embed, remote image or active link
- **THEN** the plugin rejects the scene or neutralizes that content before rendering, without contacting the destination or submitting a prompt

### Requirement: Recover locally and preserve the original
The viewer SHALL provide a user-triggered download of the original valid file and a bounded error state for absent, invalid, unsupported, oversized or unavailable scenes. A failure MUST NOT disable the surrounding transcript or leave an unrelated stale drawing visible.

#### Scenario: Download after navigating
- **WHEN** the reader downloads the loaded file after panning or zooming
- **THEN** its filename and bytes match the source snapshot, with no viewport changes saved

#### Scenario: Retry a failed load
- **WHEN** a file is missing, malformed, truncated or over the documented limit, or the viewer fails to load
- **THEN** the message shows a concise explanation without raw file contents and offers retry where applicable
- **AND** after the cause is fixed, retry loads the valid file without restarting the chat

#### Scenario: Empty scene
- **WHEN** a valid drawing has no visible elements
- **THEN** the reader sees an empty drawing indication, not a corrupt-file warning or an earlier scene
