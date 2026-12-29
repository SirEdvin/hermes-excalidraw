# Hermes Excalidraw

Explore a diagram where the agent sent it: inside a Hermes conversation.

**Status: planning for v0.1.0.** This branch does not yet contain an installable viewer. The first target is Hermes Webapp, using the transcript interface shared with Hermes Desktop.

## Planned workflow

Ask the agent to save a standard Excalidraw scene in the chat workspace and include a standalone line like this in its reply:

```text
::excalidraw{file="docs/architecture.excalidraw"}
```

The viewer should fit the drawing, let you pan, zoom and expand it, then return to the same message. Download gives you the original file. Viewing should never change the drawing or send it to a third party.

## Roadmap

1. **Inline reader** — [proposal](openspec/changes/add-inline-viewer/proposal.md), [behavior](openspec/changes/add-inline-viewer/specs/inline-excalidraw/spec.md), [design](openspec/changes/add-inline-viewer/design.md), [implementation checklist](openspec/changes/add-inline-viewer/tasks.md).
2. **Potential follow-up:** read private ExcaliDash drawings by ID through a server-side adapter. Keep credentials on the server and require explicit configuration.
3. **Separate decisions:** refresh, explicit editing and save, and a plugin-owned tool-media renderer. No generic attachment interception.

## Planning checks

```sh
openspec status --change add-inline-viewer
openspec validate add-inline-viewer --type change --strict --no-interactive
```
