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
  return !streaming &&
    Object.keys(attrs).length === 1 &&
    typeof attrs.file === 'string' &&
    source === `::excalidraw{file="${attrs.file}"}`
    ? attrs.file
    : null
}
