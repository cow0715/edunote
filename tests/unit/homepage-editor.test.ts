import { siteOnly } from '@/components/homepage/studio/audience'
import { describe, expect, it, vi } from 'vitest'
import { loadImages, readPublic, reconcilePosts, flatten, hydrate, youtubeId, imageBucket, isFile, block, persist, reorder, safeLink, homepageUrl, sampleWarning, starter, toPublic } from '@/components/homepage/studio/model'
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
    expect(rpc).toHaveBeenCalledWith('save_homepage_scoped', { post_id: null, expected: null, draft: doc, published: null, publish: false })
    await persist(db, { doc, revision: 'next' }, {}, true, new Set())
    expect(rpc).toHaveBeenLastCalledWith('save_homepage_scoped', { post_id: null, expected: 'next', draft: doc, published: toPublic(siteOnly(doc)), publish: true })
    rpc.mockResolvedValue({ error: { message: 'homepage_conflict' } })
    await expect(persist(db, { doc, revision: null }, {}, true, new Set())).rejects.toThrow('다른 창')
  })
  it('recovers live posts absent from a legacy draft and marks changed copies as pending', () => {
    const post = { ...block('news','기존 공지'),section:'notice' as const, audience:{web:true,course:'off' as const,parents:false,classIds:[]} }
    const saved = { ...starter(),blocks:[block('news','기존 공지')] }
    expect(reconcilePosts(saved,[post]).blocks).toEqual(saved.blocks)
    expect(reconcilePosts(saved,[]).blocks[0]).toMatchObject({visible:false,pending:true})
    expect(reconcilePosts(saved,[{...post,title:'이전'}]).blocks[0]).toMatchObject({visible:true,pending:true})
    expect(reconcilePosts({...saved,blocks:[]},[post]).blocks).toEqual([post])
  })
  it('treats a withdrawn first notice as an empty site', async () => {
    const db = {from:()=>({select:()=>({eq:()=>({maybeSingle: async()=>({data:{body:{...starter(),blocks:[]}}})})})})}
    await expect(readPublic(db as unknown as SupabaseClient)).resolves.toBeNull()
  })
  it('stores a new WebP once across draft and publication, keeping old image ids intact', async () => {
    const upload = vi.fn().mockResolvedValue({ error: null })
    const from = vi.fn().mockReturnValue({ upload })
    const rpc = vi.fn().mockResolvedValue({ data: 'next' })
    const db = { storage: { from }, rpc } as unknown as SupabaseClient
    const id = '00000000-0000-4000-8000-000000000001'
    const file = id + '.webp'
    expect(isFile('../' + file)).toBe(false)
    expect(isFile(id)).toBe(false)
    const doc = starter()
    doc.blocks = [block('a','시간표','안내',file),block('b','이전 교재','',id)]
    doc.blocks[0].layout = 'left'
    const uploaded = new Set<string>()
    await persist(db, { doc, revision:null }, { [file]:'data:image/webp;base64,UklGRg==' }, false, uploaded)
    await persist(db, { doc, revision:'next' }, {}, true, uploaded)
    expect(from).toHaveBeenCalledWith(imageBucket)
    expect(upload).toHaveBeenCalledTimes(1)
    expect(upload).toHaveBeenCalledWith(file, new Uint8Array([82,73,70,70]), expect.objectContaining({ upsert:false, cacheControl:'0', contentType:'image/webp' }))
    expect(rpc.mock.calls[1][1].published.blocks).toEqual(doc.blocks)
  })
  it('checks access again when reopening a previously downloaded WebP', async () => {
    const image = '00000000-0000-4000-8000-000000000005.webp'
    const download = vi.fn().mockResolvedValue({ data: null, error: { message: 'hidden' } })
    const db = { storage: { from: () => ({ download }) } } as unknown as SupabaseClient
    const doc = starter()
    doc.blocks[0].image = image
    await expect(loadImages(db, doc)).rejects.toThrow('이미지')
    expect(download).toHaveBeenCalledWith(image, {}, { cache: 'no-store' })
  })
  it('does not publish a missing file or a failed upload', async () => {
    const rpc = vi.fn()
    const db = { storage: { from: () => ({ upload: async () => ({ error: {} }) }) }, rpc } as unknown as SupabaseClient
    const file = '00000000-0000-4000-8000-000000000003.webp'
    const doc = starter()
    doc.blocks[0].image = file
    const cases: Record<string, string>[] = [{}, { [file]:'data:image/webp;base64,UklGRg==' }]
    for (const images of cases) {
      await expect(persist(db, { doc, revision:null }, images, true, new Set())).rejects.toThrow('이미지')
    }
    expect(rpc).not.toHaveBeenCalled()
  })
})

describe('homepage blocks', () => {
  it('round-trips albums with flat image references for storage policies', () => {
    const photos = [{ image:'one', alt:'시간표' },{image:'two',alt:'교재'}]
    const album = {...block('pictures'),kind:'slides' as const,photos}
    const doc = {...starter(), blocks:[album,{...album,id:'hidden',visible:false}]}
    expect(hydrate(flatten(doc))).toEqual(doc)
    const live = flatten(toPublic(doc))
    expect(live.blocks.map(x=>x.image)).toEqual(['','one','two'])
    expect(live.blocks.every(x => x.visible)).toBe(true)
    expect(toPublic(hydrate(live)).blocks).toEqual([album])
    expect(() => toPublic({...doc,blocks:[{...album,photos:[{image:'one',alt:''}]}]})).toThrow('설명')
  })
  it('requires content beyond separators and validates actionable blocks', () => {
    const line = {...block('l'),kind:'line' as const}
    expect(() => toPublic({...starter(),blocks:[line]})).toThrow()
    expect(toPublic({...starter(),blocks:[line,block('a','내용')]}).blocks[0]).toEqual(line)
    for (const kind of ['video','button','faq'] as const) {
      expect(() => toPublic({...starter(),blocks:[{...block('a','제목'),kind}]})).toThrow()
    }
  })
  it('restricts video embeds to IDs from supported YouTube URLs', () => {
    for (const url of ['youtu.be/abcdefghijk?t=1','www.youtube.com/watch?v=abcdefghijk','youtube.com/shorts/abcdefghijk']) {
      expect(youtubeId('https://' + url)).toBe('abcdefghijk')
    }
    expect(youtubeId('https://youtube.com.invalid/watch?v=abcdefghijk')).toBe('')
    expect(youtubeId('https://youtu.be/abc/def')).toBe('')
  })
})
