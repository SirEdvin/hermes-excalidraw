// Build a new render copy. Never spread a scene, element, file or appState
// into the renderer: its importer accepts much more than a viewer needs.
function check(ok: unknown): asserts ok {
  if (!ok) throw Error('Unsupported or invalid drawing')
}
function record(value: unknown): asserts value is Record<string, any> {
  check(value && typeof value === 'object' && !Array.isArray(value))
}
function number(n: unknown, min = -1e6, max = 1e6) {
  check(typeof n === 'number' && n >= min && n <= max)
  return n
}
function id(value: unknown) {
  check(typeof value === 'string' && /^[a-zA-Z0-9_-]{1,128}$/.test(value) && !(value in Object.prototype))
  return value
}
function color(value: unknown) {
  check(typeof value === 'string' && /^(?:transparent|#[a-f0-9]{3,8}|[a-z]{1,24})$/i.test(value))
  return value
}
function png(url: string) {
  check(typeof url === 'string' && /^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/.test(url))
  const raw = atob(url.slice(22))
  const view = new DataView(Uint8Array.from(raw, (c) => c.charCodeAt(0)).buffer)
  check(raw.startsWith('\x89PNG\r\n\x1a\n\0\0\0\rIHDR') && raw.endsWith('\0\0\0\0IEND\xaeB`\x82'))
  const pixels = number(view.getUint32(16), 1, 4096) * number(view.getUint32(20), 1, 4096)
  for (let offset = 8; offset < raw.length; ) {
    const kind = raw.slice(offset + 4, offset + 8)
    check(kind !== 'acTL')
    offset += view.getUint32(offset) + 12
    check(offset <= raw.length)
  }
  return pixels
}

export function parseScene(text: string) {
  check(new TextEncoder().encode(text).length <= 4194304)
  const scene: unknown = JSON.parse(text)
  record(scene)
  check(
    scene.type === 'excalidraw' &&
      scene.version === 2 &&
      Array.isArray(scene.elements) &&
      scene.elements.length <= 2000,
  )
  const files: Record<string, { id: string; mimeType: 'image/png'; dataURL: string; created: number }> =
    Object.create(null)
  let pixels = 0,
    points = 0,
    chars = 0
  record(scene.files ?? {})
  check(Object.keys(scene.files ?? {}).length <= 256)
  for (const [key, file] of Object.entries(scene.files ?? {})) {
    record(file)
    check(id(key) === file.id && file.mimeType === 'image/png')
    pixels += png(file.dataURL)
    check(pixels <= 16_777_216)
    files[key] = { id: key, mimeType: 'image/png', dataURL: file.dataURL, created: 1 }
  }
  const ids = new Set<string>()
  const elements: Record<string, any>[] = []
  for (const el of scene.elements) {
    record(el)
    if (el.isDeleted === true) continue
    const key = id(el.id)
    check(!ids.has(key))
    ids.add(key)
    const groups = el.groupIds ?? []
    check(Array.isArray(groups) && groups.length <= 64)
    const item: Record<string, any> = {
      id: key,
      groupIds: groups.map(id),
      locked: el.locked === true,
      type: el.type,
      x: number(el.x),
      y: number(el.y),
      width: number(el.width, 0),
      height: number(el.height, 0),
      angle: number(el.angle ?? 0),
      opacity: number(el.opacity ?? 100, 0, 100),
      strokeWidth: number(el.strokeWidth ?? 1, 0, 50),
      strokeColor: color(el.strokeColor ?? 'black'),
      backgroundColor: color(el.backgroundColor ?? 'transparent'),
      seed: number(el.seed ?? 1, -4294967296, 4294967296),
      roughness: number(el.roughness ?? 1, 0, 3),
      fillStyle: ['solid', 'cross-hatch', 'zigzag'].includes(el.fillStyle) ? el.fillStyle : 'hachure',
      strokeStyle: ['dotted', 'dashed'].includes(el.strokeStyle) ? el.strokeStyle : 'solid',
      frameId: el.frameId == null ? null : id(el.frameId),
      roundness: el.roundness ? { type: 3 } : null,
    }
    switch (el.type) {
      case 'rectangle':
      case 'ellipse':
      case 'diamond':
        break
      case 'frame':
        check(!item.frameId && (el.name == null || (typeof el.name === 'string' && el.name.length <= 256)))
        item.name = el.name ?? null
        break
      case 'text':
        check(typeof el.text === 'string' && el.text.length <= 16384)
        chars += el.text.length
        check(chars <= 200000)
        Object.assign(item, {
          text: el.text,
          containerId: el.containerId == null ? null : id(el.containerId),
          verticalAlign: ['middle', 'bottom'].includes(el.verticalAlign) ? el.verticalAlign : 'top',
          fontFamily: 6,
          fontSize: number(el.fontSize ?? 20, 1, 512),
          lineHeight: number(el.lineHeight ?? 1.35, 0.5, 5),
          textAlign: ['center', 'right'].includes(el.textAlign) ? el.textAlign : 'left',
        })
        break
      case 'freedraw':
      case 'line':
      case 'arrow':
        check(Array.isArray(el.points) && el.points.length >= 2)
        points += el.points.length
        check(points <= 100000)
        item.points = el.points.map((p: unknown) => {
          check(Array.isArray(p) && p.length === 2)
          return [number(p[0]), number(p[1])]
        })
        if (el.type === 'freedraw') Object.assign(item, { pressures: [], simulatePressure: true })
        else
          Object.assign(item, {
            startArrowhead: el.startArrowhead ? 'arrow' : null,
            endArrowhead:
              el.endArrowhead || (el.type === 'arrow' && el.endArrowhead === undefined) ? 'arrow' : null,
          })
        break
      case 'image':
        check(files[id(el.fileId)])
        Object.assign(item, { fileId: el.fileId, status: 'saved', scale: [1, 1] })
        break
      default:
        check(false)
    }
    if (item.opacity > 0) elements.push(item)
  }
  const frames = new Set(elements.filter((e) => e.type === 'frame').map((e) => e.id))
  for (const e of elements) if (!frames.has(e.frameId)) e.frameId = null
  const byId = new Map(elements.map((e) => [e.id, e]))
  for (const label of elements) {
    if (!label.containerId) continue
    const shape = byId.get(label.containerId)
    if (shape && ['rectangle', 'ellipse', 'diamond', 'arrow'].includes(shape.type) && !shape.boundElements)
      shape.boundElements = [{ id: label.id, type: 'text' }]
    else label.containerId = null
  }
  return { elements, files }
}
