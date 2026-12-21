export type CallSignal = 'cancel' | 'reject' | 'end' | 'switch-video' | 'switch-audio'
type Handler = (signal: CallSignal, fromPeerId: string) => void

const handlers = new Set<Handler>()

export function onCallSignal(handler: Handler): () => void {
  handlers.add(handler)
  return () => handlers.delete(handler)
}

export function emitCallSignal(signal: CallSignal, fromPeerId: string) {
  for (const h of handlers) h(signal, fromPeerId)
}