import { renderPreview } from './preview'
import { createRoot } from 'react-dom/client'
import { Excalidraw, getCommonBounds } from '@excalidraw/excalidraw'

let editable = false
let nonce: string
let api,
  theme = 'light',
  fitted = true,
  ready = false
let x = 0,
  y = 0,
  z = 1
function report(type: string) {
  parent.postMessage({ type, nonce }, '*')
}
function redraw() {
  if (!ready || !innerWidth || !innerHeight) return
  const elements = api.getSceneElements()
  if (editable) {
    if (elements.length) api.scrollToContent(elements, { fitToContent: true, viewportZoomFactor: 0.72 })
    return
  }
  if (fitted) {
    const [l, t, r, b] = getCommonBounds(elements)
    x = (l + r) / 2
    y = (t + b) / 2
    z = Math.min(2, innerWidth / Math.max(1, r - l + 36), innerHeight / Math.max(1, b - t + 64)) * 0.9
  }
  api.updateScene({
    appState: { zoom: { value: z }, scrollX: innerWidth / (2 * z) - x, scrollY: innerHeight / (2 * z) - y },
  })
  document.body.dataset.view = JSON.stringify({ x, y, z, count: elements.length })
}
function render(scene) {
  const root = createRoot(document.getElementById('root')!)
  const draw = () =>
    root.render(
      <Excalidraw
        initialData={editable ? { ...scene, appState: { currentItemFontFamily: 6 } } : scene}
        UIOptions={{
          canvasActions: {
            loadScene: false,
            saveToActiveFile: false,
            saveAsImage: false,
            export: false,
            changeViewBackgroundColor: false,
          },
          tools: { image: false },
        }}
        onLinkOpen={(_, event) => event.preventDefault()}
        onPaste={() => false}
        theme={theme}
        viewModeEnabled={!editable}
        zenModeEnabled={!editable}
        handleKeyboardGlobally={false}
        autoFocus={false}
        detectScroll={false}
        validateEmbeddable={false}
        excalidrawAPI={(instance) => {
          api = instance
        }}
        onChange={(elements, state) => {
          document.body.dataset.rendered = JSON.stringify({
            count: elements.length,
            z: state.zoom.value,
            scrollX: state.scrollX,
            scrollY: state.scrollY,
          })
          if (ready || (!editable && !elements.length)) return
          ready = true
          requestAnimationFrame(() => {
            redraw()
            report('drawn')
          })
        }}
      />,
    )
  draw()
  new ResizeObserver(redraw).observe(document.documentElement)
  return draw
}
let repaint
if (window === parent) window.renderPreview = renderPreview
else addEventListener('message', async (event) => {
  const d = event.data
  if (event.source !== parent || !d || typeof d.nonce !== 'string') return
  if (!nonce && d.type === 'init') {
    nonce = d.nonce
    theme = d.theme
    try {
      await Promise.all(
        Object.values(d.scene.files).map(async (file: any) => {
          const image = new Image()
          image.src = file.dataURL
          await image.decode()
        }),
      )
      editable = d.editable === true
      if (editable) {
        document.getElementById('root')!.inert = false
        // The editor never imports arbitrary dropped files or external library payloads.
        for (const name of ['drop', 'dragover', 'paste'])
          window.addEventListener(
            name,
            (e) => {
              if (
                name === 'paste' &&
                e.target instanceof HTMLTextAreaElement &&
                !(e as ClipboardEvent).clipboardData?.files.length
              )
                return
              e.preventDefault()
              e.stopImmediatePropagation()
            },
            true,
          )
      }
      repaint = render(d.scene)
    } catch {
      report('failed')
    }
    return
  }
  if (!nonce || nonce !== d.nonce) return
  if (d.type === 'theme' && ['light', 'dark'].includes(d.theme)) {
    theme = d.theme
    repaint?.()
    return
  }
  if (!ready) return
  if (editable && d.type === 'snapshot' && Number.isSafeInteger(d.request)) {
    try {
      const elements = api.getSceneElements()
      const files = api.getFiles()
      const used = Object.fromEntries(
        elements.filter((e) => e.type === 'image').map((e) => [e.fileId, files[e.fileId]]),
      )
      const drawing = JSON.stringify({ type: 'excalidraw', version: 2, elements, files: used })
      parent.postMessage(
        { type: 'copy', nonce, request: d.request, drawing: drawing.length <= 4194304 ? drawing : null },
        '*',
      )
    } catch {
      parent.postMessage({ type: 'copy', nonce, request: d.request, drawing: null }, '*')
    }
    return
  }
  if (d.type === 'fit') fitted = true
  else if (d.type === 'pan' && [d.dx, d.dy].every(Number.isFinite)) {
    fitted = false
    x -= d.dx / z
    y -= d.dy / z
  } else if (d.type === 'zoom' && [d.factor, d.dx, d.dy].every(Number.isFinite) && d.factor > 0) {
    fitted = false
    const next = Math.min(30, Math.max(0.00001, z * d.factor))
    x += d.dx * (1 / z - 1 / next)
    y += d.dy * (1 / z - 1 / next)
    z = next
  } else return
  redraw()
})
