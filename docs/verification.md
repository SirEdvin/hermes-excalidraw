# 0.1.0 verification

Reference: Hermes Agent `958a682d22feafc6d93a7037f24b51b8128f000a` (Webapp client `1.1.2+2845`, gateway `1.1.2`), Linux, Python 3.14.9, Node 24.15.0, npm 11.12.1, Chromium 151.0.7922.34 headless. See the [build and test sequence](../README.md). Run `npm run e2e` after packaging, with `HERMES_SOURCE` set to the matching checkout and `python3` from the Hermes environment. `CHROMIUM` optionally selects an existing browser executable.

The Playwright test creates a fresh HOME, unpacks the ZIP into its plugin directory, enables its Python half and sets the Webapp's opt-in preference. It starts the real gateway with a loopback-only listener, no provider credentials, a closed inference endpoint and lazy installs disabled. It asks the private control socket for a single-use launch link. No assistant inference: `seed.py` records the skill's sample request and completed assistant responses through Hermes session storage. No mocked SDK, native file bridge or substituted render endpoint.

In the completed North reply the normal text and fenced example precede one viewer. The host loads the single ESM file below its 16 MiB ceiling; its `SandboxedFrame` creates the Webapp shell and opaque inner document. Chromium found Excalidraw's static and interactive canvases and a loaded Nunito font. The sample shows a framed Browser → Gateway → Files flow, freehand mark, rule and striped PNG. South uses the same relative path in a different workspace; its first label reads Second. Browser requests are restricted to the test origin. Screenshots are local test output only; do not publish profile screenshots.

## Results on the synthetic sample

- Four Node and four Python tests passed. Streaming was tested at the directive gate, not with a live model. They also cover invalid ownership, route changes, path and link rejection, file and JSON budgets, unsupported elements and image bounds.
- An unauthenticated POST returned 401. The authenticated Webapp read both workspaces, including a real North response delayed until South was active. Original downloads matched each workspace byte for byte. The North source remained unchanged. No external browser requests or uncaught page errors were observed.
- The 13-element scene fitted at center (375, 170), zoom 0.845 at the wide test size. Wheel zoom and drag moved it to approximately (325, 145) at 1.211; two CDP touch points took zoom to 2.624. Keyboard zoom, Fit, Escape, Close, focus return, inactive thread scrolling, typing, paste and drop ran against the installed viewer. Expansion checked the actual Excalidraw app state, not just the host toolbar.
- The host theme shortcut switched the guest to dark. Desktop-width and 360 CSS px layouts kept controls inside the card. Local sample-only captures: `test-results/sample.png` (wide), `test-results/narrow.png` (narrow), `test-results/south.png` (other owner). The test regenerates these; captures are excluded from Git and the ZIP.
- Missing → malformed → empty, reopening a valid scene, an intentionally blocked guest shell followed by Retry, a link-bearing scene, ignored foreign frame messages, and UI disable/reload all ran in the same isolated gateway. Disable used the host's persisted preference, not a click through the settings UI.

## Native coverage

The Webapp uses Desktop's shared `TRANSCRIPT_DIRECTIVE_AREA`, `focusedStoredSessionId`, `focusedSessionOwner`, gateway epoch, `ctx.rest`, and `SandboxedFrame`. The native path in `apps/desktop/src/components/ui/sandboxed-frame.tsx` loads the data URL directly instead of relaying through a guest shell. Native Electron was source-reviewed, not launched or certified.
