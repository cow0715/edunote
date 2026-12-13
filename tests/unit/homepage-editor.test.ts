import { describe, expect, it, vi } from 'vitest'
import { block, persist, reorder, safeLink, homepageUrl, sampleWarning, starter, toPublic } from '@/components/homepage/studio/model'
import type { SupabaseClient } from '@supabase/supabase-js'

describe('homepage editorial workflow', () => {
  it('uses Pages only in production and allows an explicit HTTPS override', () => {
    expect(homepageUrl('production')).toBe('https://chujihye.pages.dev/')
    expect(homepageUrl('preview')).toBe('')
    expect(homepageUrl('production', 'https://example.org')).toBe('https://example.org/')
    expect(homepageUrl('production', 'javascript:alert(1)')).toBe('')
  })
  it('checks only visible examples and the shared contact details', () => {
    const doc = starter()
    expect(sampleWarning(doc)).toContain('연락처')
    doc.phones = ''
    expect(sampleWarning(doc)).toContain('이미지')
    doc.blocks[0].visible = false
    expect(sampleWarning(doc)).toContain('시간표')
    doc.blocks.forEach(b => { b.visible = false })
    doc.blocks.push(block('faq', 'Q. 수강 신청 방법', '학원에 문의하세요.'))
    expect(sampleWarning(doc)).toBe('')
  })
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
