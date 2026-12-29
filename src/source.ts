type Owner = { id: string | null; profile: string; connectionId: string; epoch: number }
export function canRead(start: Owner, now: Owner) {
  return Boolean(
    start.id &&
      start.connectionId &&
      start.profile &&
      start.id === now.id &&
      start.profile === now.profile &&
      start.connectionId === now.connectionId &&
      start.epoch === now.epoch,
  )
}

export function directive({
  attrs,
  source,
  streaming,
}: {
  attrs: Record<string, string>
  source: string
  streaming: boolean
}) {
  const editable = attrs.editable === 'true'
  return !streaming &&
    Object.keys(attrs).length === (editable ? 2 : 1) &&
    typeof attrs.id === 'string' &&
    /^[0-9a-f]{32}$/.test(attrs.id) &&
    source === `::excalidraw{id="${attrs.id}"${editable ? ' editable="true"' : ''}}`
    ? attrs.id
    : null
}
