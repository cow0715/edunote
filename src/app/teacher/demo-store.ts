import { seasonDocument } from './season-feed'
import { isBoard, isPost, siteOnly, validateTargets, websiteBlocks } from '@/components/homepage/studio/audience'
import { ready, validate, type Item } from '@/components/homepage/studio/catalog'
import { isFile, reconcilePosts, toPublic, type Images, type Snapshot } from '@/components/homepage/studio/model'
import type { DemoControls, DemoQuestion } from '@/components/homepage/studio/demo-types'
import portrait from '@/components/homepage/portrait.webp'
import lesson from '@/components/homepage/lesson.webp'
import collection from '@/components/homepage/collection.webp'
import { sample, sampleQuestions, sampleClasses } from './sample'

export const artwork: Images = {
  profile: '/teacher/season/profile.webp', portrait: portrait.src, lesson: lesson.src,
  'book-syntax': collection.src, 'book-reading': collection.src, 'book-final': collection.src,
}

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
// Keep the earlier fixture workspace intact when opening the instructor's local draft.
export const seasonInitial: Workspace = {
  ...initial,
  draft: { ...initial.draft, doc: seasonDocument },
  history: [{ published_at: date, body: toPublic(ready(seasonDocument)) }],
  posted: seasonDocument.blocks.filter(isPost),
  questions: [],
}
export const updates = 'teacher-season-2027-v1'
const conflict = '다른 창에서 시안이 변경됐습니다. 작성한 내용을 복사하고 새로고침해 주세요.'

// All sample files and edits live together, independently of EduNote sessions.
async function transaction<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => Promise<T>) {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open(updates, 1)
    req.onupgradeneeded = () => req.result.createObjectStore('demo')
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
  try {
    const tx = db.transaction('demo', mode)
    const done = new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve()
      tx.onabort = () => reject(new Error('시안을 저장할 공간이 부족하거나 브라우저 저장소가 차단됐습니다.'))
    })
    const [value] = await Promise.all([run(tx.objectStore('demo')), done])
    return value
  } finally {
    db.close()
  }
}

function read<T>(store: IDBObjectStore, key: string) {
  return new Promise<T | undefined>((resolve, reject) => {
    const req = store.get(key)
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}

async function current(store: IDBObjectStore) {
  return migrateDemo((await read<Workspace>(store, 'workspace')) ?? seasonInitial)
}

export const loadDemo = () => transaction('readonly', current)

function announce() {
  if (typeof BroadcastChannel === 'undefined') return
  const channel = new BroadcastChannel(updates)
  channel.postMessage('refresh')
  channel.close()
}

async function change(update: (data: Workspace) => Workspace) {
  const next = await transaction('readwrite', async store => {
    const state = update(await current(store))
    store.put(state, 'workspace')
    return state
  })
  announce()
  return next
}

export async function downloadDemo(file: string, title: string) {
  const a = document.createElement('a')
  if (/^sample-[a-z-]+$/.test(file)) {
    a.href = '/teacher/samples/' + file
  } else {
    const blob = await transaction('readonly', store => read<Blob>(store, 'file:' + file))
    if (!blob) throw new Error('저장된 자료를 찾을 수 없습니다.')
    a.href = URL.createObjectURL(blob)
    setTimeout(() => URL.revokeObjectURL(a.href), 30000)
  }
  a.download = title || file
  a.click()
}

// Earlier snapshots kept class recipients only for notices and resources.
// Reviews and FAQ entries are web-only, so recover those from the live page.
function postedItems(state: Workspace): Item[] {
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

export function controls(data: Workspace, set: (data: Workspace) => void, reset: () => void): DemoControls {
  return {
    questions: data.questions,
    posted: postedItems(data),
    history: data.history,
    download: downloadDemo,
    async upload(name, file) {
      await transaction('readwrite', async store => { store.add(file, 'file:' + name) })
    },
    async changeQuestions(questions) {
      set(await change(prev => {
        if (prev.questionRevision !== data.questionRevision) throw new Error(conflict)
        return { ...prev, questions, questionRevision: crypto.randomUUID() }
      }))
    },
    async save(snapshot, images, publish, postId) {
      const next = await change(prev => saveDemo(prev, snapshot, images, publish, postId))
      set(next)
      return next.draft.revision!
    },
    async reset() {
      await transaction('readwrite', async store => { store.clear() })
      set(seasonInitial)
      reset()
      announce()
    },
  }
}
