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

function Drawing({ session, artifact, editable }) {
  const owner = useValue(host.state.focusedSessionOwner)
  const id = useValue(host.state.focusedStoredSessionId)
  const epoch = useGatewayActivationEpoch()
  const [attempt, retry] = useState(0)
  const scope = { ...owner, id: session, epoch }
  if (!canRead(scope, { ...owner, id, epoch }))
    return <small>Focus the owning chat to view this drawing.</small>
  return (
    <Snapshot
      key={JSON.stringify([session, owner.connectionId, owner.profile, epoch, artifact, editable, attempt])}
      {...{ scope, artifact, editable }}
      retry={() => retry((n) => n + 1)}
    />
  )
}

function Snapshot({ scope, artifact, editable, retry }) {
  const [value, setValue] = useState(null)
  const [error, setError] = useState('')
  useEffect(() => {
    let live = true
    async function read() {
      if (!canRead(scope, current())) return
      let message = 'Drawing unavailable. Check the snapshot ID, profile and plugin access.'
      try {
        const result = await host.request('plugin.hermes-excalidraw.scene', {
          id: artifact,
        })
        if (!live || !canRead(scope, current())) return
        if (result?.id !== artifact || typeof result.drawing !== 'string' || typeof result.name !== 'string')
          throw Error()
        message = 'Invalid or unsupported Excalidraw scene.'
        const scene = parseScene(result.drawing)
        const bytes = new TextEncoder().encode(result.drawing)
        setValue({ bytes, scene, name: result.name, editable: result.editable === true })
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
    a.download = value.name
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
      file={value.name}
      download={download}
      edit={editable && value.editable ? { scope, artifact, current: () => canRead(scope, current()) } : null}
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
          const artifact = directive(props)
          if (!props.streaming && props.attrs.file && !artifact)
            return <small>Legacy drawing: ask the agent to republish this file as a snapshot.</small>
          return artifact ? (
            <Drawing
              session={props.sessionId}
              artifact={artifact}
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
