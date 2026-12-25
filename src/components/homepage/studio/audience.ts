import type { Item } from './catalog'
import type { Document } from './model'

export type Audience = {
  web: boolean
  course: 'off' | 'all' | 'classes'
  classIds: string[]
  parents: boolean
}
export type ClassOption = { id: string; name: string }

export function isBoard(item: Item) {
  return item.section === 'notice' || item.section === 'resource' || (!item.section && item.id === 'news')
}

export const question = (b: Item) => b.kind === 'faq' || (!b.kind && /^Q[.．]/i.test(b.title))

// Only notices and resources have a course audience. Reviews and FAQ are web-only.
export function isPost(item: Item) {
  return !item.group && (isBoard(item) || item.section === 'review' || item.section === 'faq' ||
    (!item.section && question(item)))
}

// Website batches never include a post or a child of a flattened post gallery.
export function siteOnly(doc: Document): Document {
  const posts = new Set(doc.blocks.filter(isPost).map(b => b.id))
  return { ...doc, blocks: doc.blocks.filter(b => !posts.has(b.group ?? b.id)) }
}

export function newAudience(): Audience {
  return { web: false, course: 'all', classIds: [], parents: false }
}

function valid(value: Audience): boolean {
  const ids = value?.classIds
  return !!value && typeof value.web === 'boolean' && typeof value.parents === 'boolean' &&
    ['off', 'all', 'classes'].includes(value.course) && Array.isArray(ids) &&
    ids.every(id => typeof id === 'string' && id.trim().length > 0) &&
    new Set(ids).size === ids.length && (value.course === 'classes' || ids.length === 0) &&
    (value.course !== 'off' || !value.parents)
}

export function audienceOf(item: Item): Audience {
  // Documents saved before target selection existed were website-only.
  if (!Object.hasOwn(item, 'audience')) return { web: true, course: 'off', classIds: [], parents: false }
  if (item.audience && valid(item.audience)) return item.audience
  return { web: false, course: 'off', classIds: [], parents: false }
}

export function audienceError(item: Item, classes?: ClassOption[]) {
  if (!isBoard(item)) return ''
  const a = audienceOf(item)
  if (Object.hasOwn(item, 'audience') && (!item.audience || !valid(item.audience))) return '공개 대상을 다시 선택해 주세요.'
  if (item.pending || !item.visible) return ''
  if (a.course === 'off' && !a.web) return '게시할 곳을 선택해 주세요.'
  if (a.course === 'classes') {
    if (!a.classIds.length) return '반을 하나 이상 선택해 주세요.'
    if (classes && a.classIds.some(id => !classes.some(c => c.id === id))) return '현재 수업 중인 반을 다시 선택해 주세요.'
  }
  return ''
}

export function audienceLabel(item: Item, classes?: ClassOption[]) {
  const a = audienceOf(item)
  const labels: string[] = []
  if (a.web) labels.push('홈페이지')
  else if(item.fields?.listing==='locked')labels.push('수강생 전용 🔒')
  else if(item.fields?.listing==='none')labels.push('홈페이지 비노출')
  if (a.course !== 'off') {
    let scope = '전체 재원생'
    if (a.course === 'classes') {
      const first = classes?.find(c => c.id === a.classIds[0])
      scope = first ? first.name + (a.classIds.length > 1 ? ' 외 ' + (a.classIds.length - 1) + '개 반' : '') :
        a.classIds.length ? '선택한 ' + a.classIds.length + '개 반' : '반 미선택'
    }
    labels.push('내 수업 · ' + scope + (a.parents ? ' · 학부모도 열람 가능' : ''))
  }
  return labels.join(' / ') || '공개 대상 없음'
}

// Strip targeting metadata even for posts that appear in both places. A gallery's
// flattened rows inherit their parent's restriction, never their own default.
export function websiteBlocks(rows: Item[]): Item[] {
  const allowed = rows.filter(b => !b.group && !b.pending && b.visible && audienceOf(b).web && !audienceError(b)
    && (b.section !== 'review' || b.fields?.approved === 'yes'))
  const ids = new Set(allowed.map(b => b.id))
  const originals = new Set(allowed)
  return rows.filter(b => b.group ? b.visible && ids.has(b.group) : originals.has(b)).map(b => {
    if (!Object.hasOwn(b, 'audience') && !Object.hasOwn(b, 'pending')) return b
    const copy = { ...b }
    delete copy.audience
    delete copy.pending
    return copy
  })
}

// This is the editor's recipient preview only. The Share server checks real membership.
export function previewPosts(doc: Document, classId: string, parent: boolean) {
  return doc.blocks.filter((item: Item) => {
    if (!isBoard(item) || item.pending || !item.visible || audienceError(item)) return false
    const a = audienceOf(item)
    return (!parent || a.parents) &&
      (a.course === 'all' || (a.course === 'classes' && a.classIds.includes(classId)))
  }) as Item[]
}

export function validateTargets(doc: Document, classes?: ClassOption[]) {
  const ids = new Set<string>()
  const shared = new Set<string>()
  const restricted = new Set<string>()
  for (const item of doc.blocks as Item[]) {
    if (ids.has(item.id)) throw new Error('겹치는 항목이 있습니다. 새로고침 후 다시 확인해 주세요.')
    ids.add(item.id)
    const error = audienceError(item, classes)
    if (error) throw new Error((item.title || '게시글') + ' · ' + error)
    const assets = item.visible && audienceOf(item).web ? shared : restricted
    for (const key of [item.image, item.fields?.file, ...(item.photos || []).map(p => p.image)]) {
      if (key && key !== 'syntax' && key !== 'collection') assets.add(key)
    }
  }
  if ([...restricted].some(key => shared.has(key))) {
    throw new Error('비공개 파일이 홈페이지에도 연결돼 있습니다. 파일이나 공개 대상을 확인해 주세요.')
  }
}

export function publishMessage(demo: boolean) {
  return demo ? '홈페이지 시안에 반영할까요?' : '홈페이지에 반영할까요?'
}
