import { describe, expect, it, vi } from 'vitest'
import { block, persist, reorder, safeLink, starter, toPublic } from '@/components/homepage/studio/model'
import type { SupabaseClient } from '@supabase/supabase-js'

describe('homepage editorial workflow', () => {
  it('removes hidden media and empty sections without mutating the draft', () => {
    const doc = starter()
    doc.blocks[0].visible = false
    doc.blocks.push(block('empty'))
    const live = toPublic(doc)
    expect(live.blocks).toHaveLength(doc.blocks.length - 2)
    expect(JSON.stringify(live)).not.toContain('"syntax"')
    expect(doc.blocks[0].image).toBe('syntax')
  })
  it('keeps the remaining order and does not move past the ends', () => {
    const list = starter().blocks
    expect(reorder(list, 0, 2).slice(0, 3)).toEqual([list[1], list[2], list[0]])
    expect(reorder(list, 0, -1)).toBe(list)
  })
  it('restricts links and rejects empty publications', () => {
    expect(safeLink('javascript:alert(1)')).toBe('')
    expect(safeLink('https://pf.kakao.com.evil.example/', true)).toBe('')
    expect(safeLink('https://pf.kakao.com/example/chat', true)).toBeTruthy()
    expect(() => toPublic({ ...starter(), blocks: [] })).toThrow()
  })
  it('passes the current revision and keeps publication separate from saves', async () => {
    const rpc = vi.fn().mockResolvedValue({ data: 'next' })
    const db = { rpc } as unknown as SupabaseClient
    const doc = starter()
    doc.blocks[1].visible = false
    await persist(db, { doc, revision: null }, {}, false, new Set())
    expect(rpc).toHaveBeenCalledWith('save_homepage', { expected: null, draft: doc, published: null, publish: false })
    await persist(db, { doc, revision: 'next' }, {}, true, new Set())
    expect(rpc).toHaveBeenLastCalledWith('save_homepage', { expected: 'next', draft: doc, published: toPublic(doc), publish: true })
    rpc.mockResolvedValue({ error: { message: 'homepage_conflict' } })
    await expect(persist(db, { doc, revision: null }, {}, true, new Set())).rejects.toThrow('다른 창')
  })
})

