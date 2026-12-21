import { expect, it } from 'vitest'
import { controls, initial, migrateDemo, saveDemo } from '@/app/teacher/demo-store'
import { sampleClasses } from '@/app/teacher/sample'
import { isBoard, newAudience, previewPosts } from '@/components/homepage/studio/audience'
import type { Item } from '@/components/homepage/studio/catalog'
import { block, type Document } from '@/components/homepage/studio/model'

const first: Item = {
  ...block('new', '개강 안내'), section: 'notice',
  audience: { ...newAudience(), web: true, parents: true, course: 'classes', classIds: [sampleClasses[0].id] },
}
const other: Item = { ...block('other', '준비 중인 자료'), section: 'resource', pending: true, visible: false }
const draft: Document = {
  ...initial.draft.doc, brand: '새 이름', phones: '공개 전 연락처',
  blocks: [...initial.draft.doc.blocks, other, first, block('banner-2', '작업 중인 배너')],
}
const updated = '2026-12-15T04:00:00Z'
const save = (prev: typeof initial, doc: Document, publish: boolean, id?: string) =>
  saveDemo(prev, { ...prev.draft, doc, updated, sitePending: true }, {}, publish, id)
const change = (patch: Partial<Item>) => ({
  ...draft, blocks: draft.blocks.map(b => b.id === first.id ? { ...first, ...patch } : b),
})

it('publishes a single post without site drafts, recipient data or unrelated board edits', () => {
  const result = save(initial, draft, true, first.id)
  expect(result.history).toHaveLength(1)
  expect(result.draft.doc).toEqual(draft)
  expect(result.draft.sitePending).toBe(true)
  expect(result.draft.live).toBe(initial.draft.live)
  const live = result.history[0].body
  expect(live.blocks.at(-1)).toMatchObject({ id: first.id, title: first.title })
  expect(JSON.stringify(live)).not.toMatch(/작업 중인 배너|공개 전 연락처|준비 중인 자료|audience|classIds|pending/)
  const preview = { ...live, blocks: result.posted! }
  expect(previewPosts(preview, sampleClasses[0].id, true)).toContainEqual(first)
  expect(previewPosts(preview, sampleClasses[1].id, false)).not.toContainEqual(first)
  expect(() => save(result, change({ title: '편집 중', pending: true }), true, first.id)).toThrow('임시저장')
  expect(() => saveDemo(result, initial.draft, {}, true, first.id)).toThrow('다른 창')
})

it('keeps the last published version across temporary saves, other posts and site publication', () => {
  const posted = save(initial, draft, true, first.id)
  const edited = change({ title: '수정 중인 글', pending: true, audience: { ...newAudience(), course: 'classes' } })
  const pending = save(posted, edited, false)
  expect(pending.history).toEqual(posted.history)
  const another = { ...edited, blocks: edited.blocks.map(b => b.id === other.id
    ? { ...other, visible: true, pending: false } : b) }
  const published = save(pending, another, true, other.id)
  const site = save(published, another, true)
  expect(site.history).toHaveLength(2)
  expect(site.draft.sitePending).toBe(false)
  expect(site.draft.live).toBe(updated)
  expect(site.history[0].body.brand).toBe(draft.brand)
  expect(site.history[0].body.blocks.find(b => b.id === first.id)?.title).toBe(first.title)
  expect(site.history[0].body.blocks.find(b => b.id === other.id)?.title).toBe(other.title)
  expect(JSON.stringify(site.history)).not.toMatch(/수정 중인 글|pending/)
  expect(site.posted).toContainEqual(first)
})

it('moves the selected post between website and course and removes it from both on withdrawal', () => {
  const posted = save(initial, draft, true, first.id)
  const course = save(posted, change({ audience: newAudience() }), true, first.id)
  expect(course.history[0].body).toEqual(initial.history[0].body)
  expect(course.posted).toContainEqual({ ...first, audience: newAudience() })
  const hidden = save(course, change({ visible: false }), true, first.id)
  expect(hidden.posted).toEqual(initial.posted)
  const deleted = save(posted, initial.draft.doc, true, first.id)
  expect(deleted.history).toEqual(initial.history)
  expect(deleted.posted).toEqual(initial.posted)
  expect(() => save(posted, draft, true, 'banner-2')).toThrow('게시글')
})

it('protects hidden files and already posted class assets across draft changes', () => {
  const file = 'practice.pdf'
  const privatePost = change({ audience: newAudience(), fields: { file } })
  const course = save(initial, privatePost, true, first.id)
  const sharing = { ...draft, blocks: draft.blocks.map(b => b.id === other.id
    ? { ...other, fields: { file }, visible: true, pending: false } : b) }
  expect(() => save(course, sharing, true, other.id)).toThrow('비공개 파일')
  const reused = { ...other, fields: {file:'sample-syntax'} }
  const unrelated = { ...draft, blocks: [...draft.blocks, { ...reused, id:'other-hidden' }] }
  expect(save(initial, unrelated, true, first.id).history[0].body.blocks.at(-1)?.title).toBe(first.title)
  const hidden: Item = { ...other, id: 'hidden', fields: { file } }
  expect(() => save(initial, { ...sharing, blocks: [...sharing.blocks, hidden] }, true, other.id)).toThrow('비공개 파일')
})

it('does not infer a published audience from an unsynced legacy demo', () => {
  const old = { ...initial, posted: undefined, draft: { ...initial.draft, doc: draft, updated } }
  const migrated = migrateDemo(old)
  expect(controls(migrated, () => {}, () => {}).posted?.some(b => b.id === first.id)).toBe(false)
  expect(migrated.draft.doc.blocks.find(b => b.id === first.id)).toMatchObject({visible:false, pending:true})
  const removed = migrateDemo({ ...old, draft: { ...old.draft, doc: { ...draft, blocks: [] } } })
  expect(removed.draft.doc.blocks).toEqual(removed.posted)
  expect(controls({ ...initial, posted: undefined }, () => {}, () => {}).posted).toEqual(initial.posted)
})

const review: Item = {
  ...block('separate-review', '겨울 수업', '긴 문장 읽는 법을 익혔어요.'), section: 'review', fields: { approved: 'yes' },
}
const faq: Item = { ...block('separate-faq', '대기 신청이 되나요?', '학원으로 문의해 주세요.'), section: 'faq' }

it.each([review, faq])('publishes only the selected $section and keeps later drafts private', post => {
  const withPost = (item: Item): Document => ({ ...draft, blocks: [...draft.blocks, item] })
  const published = save(initial, withPost(post), true, post.id)
  expect(published.history).toHaveLength(1)
  expect(published.history[0].body.blocks).toEqual([...initial.history[0].body.blocks, post])
  expect(published.posted).toContainEqual(post)
  expect(previewPosts({ ...draft, blocks: published.posted! }, sampleClasses[0].id, false)).not.toContainEqual(post)

  const editing = withPost({ ...post, pending: true, text: '검토 중인 내용' })
  const temporary = save(published, editing, false)
  const site = save(temporary, editing, true)
  expect(site.history[0].body.brand).toBe(draft.brand)
  expect(site.history[0].body.blocks.filter(b => b.id === post.id)).toEqual([post])
  expect(JSON.stringify(site.history)).not.toContain('검토 중인 내용')
  const revised = { ...post, text: '수정한 내용' }
  const updated = save(site, withPost(revised), true, post.id)
  expect(updated.history[0].body.blocks.filter(b => b.id === post.id)).toEqual([revised])
  const hidden = save(updated, withPost({ ...post, visible: false }), true, post.id)
  const removed = save(updated, draft, true, post.id)
  for (const result of [hidden, removed]) {
    expect(result.history[0].body.blocks.some(b => b.id === post.id)).toBe(false)
    expect(result.posted).toEqual(initial.posted)
    expect(save(result, result.draft.doc, true).history[0].body.blocks.some(b => b.id === post.id)).toBe(false)
  }
})

it('rejects unapproved reviews, incomplete FAQs and class targeting for web-only posts', () => {
  const publish = (item: Item) => save(initial, { ...draft, blocks: [...draft.blocks, item] }, true, item.id)
  expect(() => publish({ ...review, fields: {approved:'no'} })).toThrow(/승인/)
  expect(() => publish({ ...review, fields: {} })).toThrow(/승인/)
  expect(() => publish({ ...faq, title:' ' })).toThrow()
  expect(() => publish({ ...faq, text:' ' })).toThrow()
  expect(() => publish({ ...faq, audience:newAudience() })).toThrow()
  expect(() => publish({ ...review, audience:newAudience() })).toThrow()
})

it('migrates old scoped demos using the live review and FAQ instead of edited drafts', () => {
  const registered = save(initial, draft, true, first.id)
  const previous = registered.posted!.filter(isBoard)
  const live = registered.history[0].body.blocks
  const liveReview = live.find((b: Item) => b.section === 'review')!
  const liveFaq = live.find((b: Item) => b.section === 'faq')!
  const edited = draft.blocks.filter(b => b.id !== liveFaq.id)
    .map(b => b.id === liveReview.id ? { ...b, text:'아직 검토 중인 후기' } : b)
  const old = { ...registered, posted: previous, draft:{ ...registered.draft, doc:{ ...draft, blocks:[...edited, faq] } } }
  const migrated = migrateDemo(old)
  expect(migrated.posted!.filter(isBoard)).toEqual(previous)
  expect(migrated.posted).toContainEqual(liveReview)
  expect(migrated.posted).toContainEqual(liveFaq)
  expect(migrated.posted).not.toContainEqual(faq)
  expect(migrated.draft.doc.blocks.find(b => b.id === liveReview.id)).toMatchObject({pending:true, visible:true})
  expect(migrated.draft.doc.blocks.find(b => b.id === faq.id)).toMatchObject({pending:true, visible:false})
  expect(migrated.draft.doc.blocks).toContainEqual(liveFaq)
  expect(migrateDemo(migrated)).toEqual(migrated)
  const site = save(migrated, migrated.draft.doc, true)
  expect(site.history[0].body.blocks).toContainEqual(liveReview)
  expect(site.history[0].body.blocks).toContainEqual(liveFaq)
  expect(site.history[0].body.blocks).not.toContainEqual(faq)
  expect(previewPosts({ ...draft, blocks: site.posted! }, sampleClasses[0].id, true)).toContainEqual(first)
})

it('clears stale site publication badges when only a review or FAQ was edited', () => {
  const draft = { ...initial.draft, sitePending:true, doc: {
    ...initial.draft.doc, blocks:[...initial.draft.doc.blocks, review, faq],
  } }
  const migrated = migrateDemo({ ...initial, draft, posted:initial.posted!.filter(isBoard) })
  expect(migrated.draft.sitePending).toBe(false)
  expect(migrated.draft.doc.blocks.find(b => b.id === review.id)).toMatchObject({visible:false, pending:true})
  expect(migrated.draft.doc.blocks.find(b => b.id === faq.id)).toMatchObject({visible:false, pending:true})
  expect(migrateDemo({ ...initial, draft:{ ...draft, doc:{ ...draft.doc, brand:'변경 대기' } } }).draft.sitePending).toBe(true)
})
