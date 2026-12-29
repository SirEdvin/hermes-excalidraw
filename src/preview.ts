import { exportToCanvas, restoreElements } from '@excalidraw/excalidraw'
import { parseScene } from './scene'

// Only the trusted build is in the page markup. Scene text arrives as a value, never as HTML.
export async function renderPreview(text: string) {
  const { elements, files } = parseScene(text)
  if (!elements.length) throw Error('Empty drawing')
  await Promise.all(
    Object.values(files).map(async (file) => {
      const image = new Image()
      image.src = file.dataURL
      await image.decode()
    }),
  )
  await document.fonts.load('20px Nunito')
  const canvas = await exportToCanvas({
    elements: restoreElements(elements, null),
    files,
    appState: { exportBackground: true, viewBackgroundColor: '#ffffff', exportWithDarkMode: false },
    exportPadding: 28,
    getDimensions(width, height) {
      const scale = Math.min(3, 2048 / Math.max(width, height))
      return { width: Math.ceil(width * scale), height: Math.ceil(height * scale), scale }
    },
  })
  if (!canvas.width || !canvas.height || Math.max(canvas.width, canvas.height) > 2048) throw Error('Size')
  return canvas.toDataURL('image/png')
}
