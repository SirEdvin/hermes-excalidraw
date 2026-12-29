# Portable previews in 0.4

`excalidraw_publish` renders the provided JSON through `preview/send.py` and `preview/render.mjs` when `preview` is true. There is no path-based preview command. Install the optional preview dependencies in the gateway profile as described in the README. Check `media` or `preview_error` in the tool response. A preview failure is not a publication failure; do not duplicate the snapshot just to retry the card.

Use the returned media line by itself. Include the directive separately for shared Webapp and mobile chats. For a known image-only client omit the directive. A native image is a static preview, not an interactive mobile editor.
