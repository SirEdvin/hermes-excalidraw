import { EditorActions } from './editor'
import { SandboxedFrame, useTheme } from '@hermes/plugin-sdk'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'

declare const GUEST: string
export function Viewer({ scene, file, download, edit, fail }) {
  const frame = useRef<HTMLIFrameElement>(null),
    dialog = useRef<HTMLDialogElement>(null)
  const pad = useRef<HTMLButtonElement>(null),
    expand = useRef<HTMLButtonElement>(null)
  const [active, engage] = useState(false),
    [full, setFull] = useState(false),
    [ready, setReady] = useState(false)
  // LAN HTTP lacks randomUUID. The frame only needs an opaque, unpredictable token.
  const [nonce] = useState(() => {
    const bytes = crypto.getRandomValues(new Uint8Array(16))
    return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')
  })
  const { resolvedMode: theme } = useTheme()
  const points = useRef(new Map<number, { x: number; y: number }>()).current
  function send(type: string, data = {}) {
    frame.current?.contentWindow?.postMessage({ ...data, type, nonce }, '*')
  }
  useLayoutEffect(() => {
    const receive = (e: MessageEvent) => {
      if (e.source !== frame.current?.contentWindow || e.data?.nonce !== nonce) return
      if (e.data.type === 'drawn') setReady(true)
      if (e.data.type === 'failed') fail()
    }
    window.addEventListener('message', receive)
    return () => window.removeEventListener('message', receive)
  }, [])
  useEffect(() => {
    send('theme', { theme })
  }, [theme])
  useEffect(() => {
    if (ready) return
    // A lazy SDK frame can sit below the fold indefinitely before first load.
    let timer: number | undefined
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) {
        observer.disconnect()
        timer = window.setTimeout(fail, 20000)
      }
    })
    observer.observe(dialog.current!)
    return () => {
      observer.disconnect()
      clearTimeout(timer)
    }
  }, [ready])
  function zoom(factor: number, dx = 0, dy = 0) {
    send('zoom', { factor, dx, dy })
  }
  function zoomAt(factor: number, x: number, y: number) {
    const box = pad.current!.getBoundingClientRect()
    zoom(factor, x - box.left - box.width / 2, y - box.top - box.height / 2)
  }
  useEffect(() => {
    if (edit) return
    const node = pad.current!
    function wheel(e: WheelEvent) {
      if (!active) return
      e.preventDefault()
      e.stopPropagation()
      zoomAt(
        Math.exp(-Math.max(-1, Math.min(1, e.deltaY * (e.deltaMode ? 0.12 : 0.003)))),
        e.clientX,
        e.clientY,
      )
    }
    node.addEventListener('wheel', wheel, { passive: false })
    return () => node.removeEventListener('wheel', wheel)
  }, [active])
  function move(e) {
    const last = points.get(e.pointerId)
    if (!last || !active) return
    const next = { x: e.clientX, y: e.clientY }
    points.set(e.pointerId, next)
    if (points.size === 1) send('pan', { dx: next.x - last.x, dy: next.y - last.y })
    else if (points.size === 2) {
      const other = [...points.values()].find((p) => p !== next)!
      const dist = (p) => Math.hypot(p.x - other.x, p.y - other.y)
      if (dist(last) > 1) zoomAt(dist(next) / dist(last), (next.x + other.x) / 2, (next.y + other.y) / 2)
    }
  }
  function toggle() {
    const node = dialog.current!
    node.close()
    if (full) {
      node.show()
      expand.current!.focus({ preventScroll: true })
    } else node.showModal()
    setFull(!full)
    engage(!full)
  }
  const button = {
    font: 'inherit',
    padding: '6px 9px',
    cursor: 'pointer',
    borderRadius: 6,
    background: 'var(--ui-fill-secondary, var(--muted))',
  }
  return (
    <div data-drawing="" style={{ height: full ? 400 : undefined, minWidth: 0 }}>
      <dialog
        open
        ref={dialog}
        aria-label="Excalidraw drawing"
        onCancel={(e) => {
          e.preventDefault()
          if (full) toggle()
        }}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.preventDefault()
            e.stopPropagation()
            if (full) toggle()
            else engage(false)
          }
        }}
        onBlur={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget)) {
            engage(false)
            points.clear()
          }
        }}
        style={{
          position: full ? 'fixed' : 'relative',
          inset: full ? 0 : 'auto',
          margin: full ? 'auto' : 0,
          padding: 0,
          overflow: 'hidden',
          width: full ? '96vw' : '100%',
          maxWidth: 'none',
          height: full ? '94dvh' : 'auto',
          maxHeight: 'none',
          display: 'flex',
          flexDirection: 'column',
          border: '1px solid var(--ui-stroke-secondary)',
          borderRadius: 10,
          background: 'var(--card)',
          color: 'var(--foreground)',
          fontSize: 13,
        }}
      >
        <div style={{ display: 'flex', gap: 4, padding: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          <strong
            style={{ flex: '1 1 130px', overflow: 'hidden', whiteSpace: 'nowrap', textOverflow: 'ellipsis' }}
            title={file}
          >
            {file.split('/').pop()}
          </strong>
          <div style={{ display: 'flex', gap: 4 }}>
            {!edit && (
              <>
                <button style={button} aria-label="Zoom out" onClick={() => zoom(0.8)}>
                  −
                </button>
                <button style={button} aria-label="Zoom in" onClick={() => zoom(1.25)}>
                  +
                </button>
              </>
            )}
            <button style={button} onClick={() => send('fit')}>
              Fit
            </button>
            <button style={button} ref={expand} onClick={toggle}>
              {full ? 'Close' : 'Expand'}
            </button>
          </div>
        </div>
        <div
          style={{
            position: 'relative',
            height: edit ? 'clamp(390px,48vh,580px)' : 'clamp(240px,40vh,440px)',
            flex: full ? 1 : undefined,
          }}
        >
          <div inert={!edit} style={{ height: '100%', pointerEvents: edit ? 'auto' : 'none' }}>
            <SandboxedFrame
              title="Excalidraw canvas"
              ref={frame}
              src={GUEST}
              onError={fail}
              onLoad={() => send('init', { scene, theme, editable: !!edit })}
            />
          </div>
          {!edit && (
            <button
              ref={pad}
              aria-label="Explore drawing"
              aria-pressed={active}
              disabled={!ready}
              style={{
                position: 'absolute',
                inset: 0,
                width: '100%',
                height: '100%',
                background: 'transparent',
                cursor: active ? 'grab' : 'zoom-in',
                touchAction: active ? 'none' : 'pan-y',
                outlineOffset: -3,
              }}
              onClick={() => engage(true)}
              onPointerDown={(e) => {
                if (e.button !== 0) return
                if (!active && e.pointerType === 'touch') return
                e.currentTarget.focus({ preventScroll: true })
                engage(true)
                e.currentTarget.setPointerCapture(e.pointerId)
                points.set(e.pointerId, { x: e.clientX, y: e.clientY })
              }}
              onPointerMove={move}
              onLostPointerCapture={(e) => points.delete(e.pointerId)}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault()
                e.stopPropagation()
              }}
              onKeyDown={(e) => {
                if (!active || !e.key.startsWith('Arrow')) return
                e.preventDefault()
                e.stopPropagation()
                send('pan', {
                  dx: e.key === 'ArrowLeft' ? 40 : e.key === 'ArrowRight' ? -40 : 0,
                  dy: e.key === 'ArrowUp' ? 40 : e.key === 'ArrowDown' ? -40 : 0,
                })
              }}
            />
          )}
        </div>
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            padding: 8,
            gap: 8,
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          {edit ? (
            <EditorActions {...{ edit, file, frame, nonce, send, ready, button }} />
          ) : (
            <span role="status">
              {!ready
                ? 'Opening…'
                : active
                  ? 'Drag to pan · Scroll to zoom · Esc to leave'
                  : 'Select the drawing to explore'}
            </span>
          )}
          <button disabled={!ready} style={button} onClick={download}>
            Download original
          </button>
        </div>
      </dialog>
    </div>
  )
}
