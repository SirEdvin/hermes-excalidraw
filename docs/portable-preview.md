# Portable previews

A reply must still show the drawing when opened in an app without the Webapp plugin. Send a normal Hermes PNG first and keep the interactive directive in a separate paragraph for the Webapp. For a known image-only client send just the PNG. Do not rely on a remote service, viewer URL, browser session, editor or public upload. A browser-side fallback alone would never run on an unsupported client.

## Implementation and checks

1. Test a real packaged helper in a temporary Hermes session. Reject traversal, foreign sessions, nonlocal terminals and bad scenes. Keep the existing HTTP route restricted to stored assistant directives.
2. Render the new reply's drawing before sending, under the local agent's session and profile, using the existing scene validator, bundled Excalidraw and offline fonts. Cache only a bounded PNG and emit a verified MEDIA line. If rendering fails, report that rather than reusing an old file.
3. Exercise the same message in a real Webapp with the plugin enabled and disabled. Check image decoding, interactions and no external requests. Native Android needs its own device check.
