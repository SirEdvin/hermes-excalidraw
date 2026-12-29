---
name: inline-excalidraw
description: Show a workspace drawing inside a Hermes reply.
---

When asked to show a drawing inline, save or verify a standard Excalidraw v2 JSON file in the current local session workspace. Use a relative path, normal directories and `.excalidraw` extension. Do not overwrite an existing drawing without permission. Check that the file is complete, no more than 4 MiB and 2,000 elements, with embedded PNGs only and no external content. Include a short text summary for accessibility.

Copyable request: **Show docs/architecture.excalidraw inline.**

Emit the following as a paragraph on its own, with blank lines around it, **without** the example fence. Substitute the actual path.

```text
::excalidraw{file="docs/architecture.excalidraw"}
```

If the client does not support the directive, give the workspace-relative path and offer the original as an ordinary Hermes file attachment if the user wants it. Never publish the drawing or send it to an external viewer.
