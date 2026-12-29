---
name: inline-excalidraw
description: Show Excalidraw drawings with a PNG and an inline viewer.
---

When sharing an Excalidraw drawing, save or verify a standard Excalidraw v2 JSON file in the current local session workspace. Use a relative path, normal directories and `.excalidraw` extension. Do not overwrite an existing drawing without permission. Check that the file is complete, no more than 4 MiB and 2,000 elements, with embedded PNGs only and no external content. Include a short text summary for accessibility.

Always include a PNG for Android and other clients without the UI plugin. After verifying the file belongs to this task, run the packaged helper in the active local Hermes terminal with its Python environment. Use the actual workspace-relative filename. Do not override session ID, profile or terminal policy.

```sh
python3 -B "${HERMES_HOME:-$HOME/.hermes}/plugins/hermes-excalidraw/preview/send.py" 'docs/architecture.excalidraw'
```

Copy the successful `MEDIA:` line exactly, by itself, without a fence. Generate a fresh one after edits. Never guess a path or reuse stale output. For known Android-only or preview-only replies, stop here.

For Desktop, Webapp or a shared/unknown client, keep the interactive drawing too. Add this standalone paragraph with blank lines around it, **without** the example fence, using the same path:

```text
::excalidraw{file="docs/architecture.excalidraw"}
```

If the helper fails, say the preview could not be made; keep the directive where appropriate. Offer the original file only if requested. Never publish or send the drawing to another service.
