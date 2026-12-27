import { isBoard, isPost, siteOnly, validateTargets, websiteBlocks } from '@/components/homepage/studio/audience'
import { ready, validate, type Item } from '@/components/homepage/studio/catalog'
import { isFile, reconcilePosts, toPublic, type Images, type Snapshot } from '@/components/homepage/studio/model'
import type { DemoControls, DemoQuestion } from '@/components/homepage/studio/demo-types'
import { sample, sampleQuestions, sampleClasses } from './homepage-data'

type Workspace = {
  draft: Snapshot
  posted?: Item[]
  history: DemoControls['history']
  images: Images
  questions: DemoQuestion[]
  questionRevision: string | null
}

const date = '2026-12-14T00:00:00Z'
export const initial: Workspace = {
  draft: { doc: sample, revision: null, updated: date, live: date, sitePending: false },
  posted: sample.blocks.filter(b => isPost(b) && b.visible),
  history: [{ published_at: date, body: toPublic(ready(sample)) }],
  images: {}, questions: sampleQuestions, questionRevision: null,
}
const conflict = '다른 창에서 시안이 변경됐습니다. 작성한 내용을 복사하고 새로고침해 주세요.'

export function postedItems(state: Workspace): Item[] {
  const { draft, history } = state
  const live = history[0].body
  const source = state.posted ?? (draft.live && draft.updated === draft.live ? draft.doc : live).blocks
  const boards = source.filter((b: Item) => isBoard(b) && b.visible && !b.pending)
  return [...boards, ...websiteBlocks(live.blocks.filter(b => isPost(b) && !isBoard(b)))]
}

export function migrateDemo(state: Workspace): Workspace {
  const posted = postedItems(state)
  const { draft } = state
  const doc = reconcilePosts(draft.doc, posted)
  // Edits to a review or FAQ used to mark the entire site as awaiting publication.
  const sitePending = JSON.stringify(ready(siteOnly(doc))) !== JSON.stringify(siteOnly(state.history[0].body))
  return { ...state, posted, draft: { ...draft, doc, sitePending } }
}

function validateFiles(publicItems: Item[], draft: Item[], postId?: string) {
  const files = (b: Item) => [b.image, b.fields?.file, ...(b.photos || []).map(photo => photo.image)]
  const allowed = new Set(publicItems.map(b => b.id))
  const publishing = publicItems.filter(b => postId === undefined ? !isPost(b) : b.id === postId)
  const shared = new Set(publishing.flatMap(files).filter(id => id && id !== 'syntax' && id !== 'collection'))
  if (draft.some(b => !allowed.has(b.id) && files(b).some(id => shared.has(id)))) {
    throw new Error('비공개 파일이 홈페이지에도 연결돼 있습니다. 파일이나 공개 대상을 확인해 주세요.')
  }
}

// Run against the state read inside the IndexedDB write transaction, not a
// potentially stale copy captured when the editor opened.
export function saveDemo(prev: Workspace, snapshot: Snapshot, images: Images, publish: boolean, postId?: string): Workspace {
  if (prev.draft.revision !== snapshot.revision) throw new Error(conflict)
  const updated = snapshot.updated ?? new Date().toISOString()
  const revision = crypto.randomUUID()
  const uploads = Object.entries(images).filter(([id]) => isFile(id))
  const draft = { ...snapshot, revision, updated, live: prev.draft.live }
  const next = { ...prev, draft, posted: postedItems(prev), images: { ...prev.images, ...Object.fromEntries(uploads) } }
  if (!publish) return next

  const current = prev.history[0]
  if (postId !== undefined) {
    const item: Item | undefined = snapshot.doc.blocks.find(b => b.id === postId)
    if ((item && !isPost(item)) || current.body.blocks.some(b => b.id === postId && !isPost(b))) {
      throw new Error('게시글을 선택해 주세요.')
    }
    next.posted = next.posted.filter(b => b.id !== postId)
    const blocks = current.body.blocks.filter(b => b.id !== postId)
    if (item?.visible) {
      if (item.pending) throw new Error('임시저장한 글은 등록 후 게시할 수 있습니다.')
      const post = { ...item }
      delete post.pending
      const error = validate(post, snapshot.doc)
      if (error) throw new Error(error)
      validateTargets({ ...current.body, blocks: [post] }, sampleClasses)
      next.posted.push(post)
      blocks.push(...websiteBlocks([post]))
    }
    // A board change updates the current web view without consuming a site restore slot.
    next.history = [{ ...current, body: { ...current.body, blocks } }, ...prev.history.slice(1)]
  } else {
    const site = toPublic(ready(siteOnly(snapshot.doc)))
    const body = { ...site, blocks: [...site.blocks, ...current.body.blocks.filter(isPost)] }
    next.history = [{ published_at: updated, body }, ...prev.history.slice(0, 5)]
    draft.live = updated
    draft.sitePending = false
  }
  const web = next.history[0].body
  validateTargets({ ...web, blocks: [...siteOnly(web).blocks, ...next.posted] })
  validateFiles(web.blocks, snapshot.doc.blocks, postId)
  return next
}
