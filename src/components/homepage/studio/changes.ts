import type { Document } from './model'

export type Timeline = { past: Document[]; future: Document[] }

export function record(t: Timeline, doc: Document, merge = false): Timeline {
  return { past: merge && t.past.length ? t.past : [...t.past.slice(-49), doc], future: [] }
}

export function travel(t: Timeline, doc: Document, redo: boolean) {
  const { past, future } = t
  const next = redo ? future.at(-1) : past.at(-1)
  if (!next) return
  return {
    doc: next,
    timeline: redo
      ? { past: [...past, doc], future: future.slice(0,-1) }
      : { past: past.slice(0,-1), future: [...future, doc] },
  }
}

// Hidden items never appear in a published snapshot. Keep them private on restore.
export function restored(draft: Document, version: Document): Document {
  const ids = new Set(version.blocks.map(b => b.id))
  const hidden = draft.blocks.filter(b => !b.visible).map(b =>
    ids.has(b.id) ? { ...b, id: crypto.randomUUID() } : b)
  return { ...version, blocks: [...version.blocks, ...hidden] }
}
