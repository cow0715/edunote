import { isPost, siteOnly } from './audience'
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
  // Board posts have an independent lifecycle. Never restore an old public post,
  // overwrite a private edit, or resurrect a deleted attachment with a site revision.
  const protectedPosts = draft.blocks.filter(isPost)
  const protectedIds = new Set(protectedPosts.map(b => b.id))
  const blocks = siteOnly(version).blocks.filter(b => !protectedIds.has(b.id))
  const ids = new Set(blocks.map(b => b.id))
  const hidden = draft.blocks.filter(b => !b.visible && !protectedIds.has(b.id)).map(b =>
    ids.has(b.id) ? { ...b, id: crypto.randomUUID() } : b)
  return { ...version, blocks: [...blocks, ...protectedPosts, ...hidden] }
}
