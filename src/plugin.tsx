import {
  host,
  useValue,
  TRANSCRIPT_DIRECTIVE_AREA,
  useGatewayActivationEpoch,
  gatewayActivationEpoch,
} from '@hermes/plugin-sdk'
import { useEffect, useState } from 'react'
import { directive, canRead } from './source'
import { parseScene } from './scene'
import { Viewer } from './viewer'

function current() {
  return {
    ...host.state.focusedSessionOwner.get(),
    id: host.state.focusedStoredSessionId.get(),
    epoch: gatewayActivationEpoch(),
  }
}

function Drawing({ ctx, session, file, editable }) {
  const owner = useValue(host.state.focusedSessionOwner)
  const id = useValue(host.state.focusedStoredSessionId)
  const epoch = useGatewayActivationEpoch()
  const [attempt, retry] = useState(0)
  const scope = { ...owner, id: session, epoch }
  if (!canRead(scope, { ...owner, id, epoch }))
    return <small>Focus the owning chat to view this drawing.</small>
  return (
    <Snapshot
      key={JSON.stringify([session, owner.connectionId, owner.profile, epoch, file, editable, attempt])}
      {...{ ctx, scope, file, editable }}
      retry={() => retry((n) => n + 1)}
    />
  )
}

function Snapshot({ ctx, scope, file, editable, retry }) {
  const [value, setValue] = useState(null)
  const [error, setError] = useState('')
  useEffect(() => {
    let live = true
    async function read() {
      if (!canRead(scope, current())) return
      let message = 'Drawing unavailable. Check the file, size and plugin access.'
      try {
        const body = {
          session: scope.id,
          profile: scope.profile,
          file,
          ...(editable ? { editable: true } : {}),
        }
        const result = await ctx.rest('/scene', { method: 'POST', body, timeoutMs: 15000 })
        if (!live || !canRead(scope, current())) return
        message = 'Invalid or unsupported Excalidraw scene.'
        if (typeof result.bytes !== 'string' || result.bytes.length > 5592408) throw Error()
        const bytes = Uint8Array.from(atob(result.bytes), (c) => c.charCodeAt(0))
        const scene = parseScene(new TextDecoder('utf-8', { fatal: true }).decode(bytes))
        setValue({ bytes, scene, revision: result.revision })
      } catch {
        if (live && canRead(scope, current())) setError(message)
      }
    }
    read()
    return () => {
      live = false
    }
  }, [])
  if (error)
    return (
      <div role="alert">
        {error}{' '}
        <button type="button" onClick={retry}>
          Retry
        </button>
      </div>
    )
  if (!value) return <small role="status">Reading drawing…</small>
  function download() {
    if (!canRead(scope, current())) return
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([value.bytes], { type: 'application/octet-stream' }))
    a.download = file.split('/').pop()
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 1000)
  }
  if (!editable && !value.scene.elements.length)
    return (
      <div>
        Empty drawing · <button onClick={download}>Download original</button>
      </div>
    )
  return (
    <Viewer
      scene={value.scene}
      file={file}
      download={download}
      edit={
        editable ? { ctx, scope, revision: value.revision, current: () => canRead(scope, current()) } : null
      }
      fail={() => setError('Viewer could not start.')}
    />
  )
}

export default {
  id: 'hermes-excalidraw',
  name: 'Inline Excalidraw',
  defaultEnabled: false,
  register(ctx) {
    ctx.register({
      id: 'drawing',
      area: TRANSCRIPT_DIRECTIVE_AREA,
      data: {
        name: 'excalidraw',
        render(props) {
          const file = directive(props)
          return file ? (
            <Drawing
              ctx={ctx}
              session={props.sessionId}
              file={file}
              editable={props.attrs.editable === 'true'}
            />
          ) : (
            props.source
          )
        },
      },
    })
  },
}
