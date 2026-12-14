import { ready } from './catalog'
import type { Format } from './format'
import type { SupabaseClient } from '@supabase/supabase-js'
import { locations, stages, notices } from '../content'
import { academyPhones } from '../public-info'

export const layouts = {
  auto: '자동 배치',
  top: '이미지 위',
  bottom: '이미지 아래',
  left: '이미지 왼쪽',
  right: '이미지 오른쪽',
} as const
export type Layout = keyof typeof layouts

export const kinds = {
  image: '이미지', text: '텍스트', mixed: '이미지와 글', grid2: '이미지 2열',
  grid3: '이미지 3열', slides: '슬라이드', video: '유튜브 영상', button: '링크 버튼',
  faq: '자주 묻는 질문', line: '구분선', space: '여백',
} as const
export type Kind = keyof typeof kinds
export type Photo = { image: string; alt: string }
export type Block = {
  kind?: Kind
  photos?: Photo[]
  group?: string
  align?: 'left' | 'center' | 'right'
  width?: 'small' | 'medium' | 'wide'
  tone?: 'white' | 'gray' | 'blue'
  spacing?: 'tight' | 'normal' | 'loose'
  menu?: string
  layout?: Layout
  id: string
  title: string
  text: string
  formats?: Format[]
  image: string
  alt: string
  link: string
  visible: boolean
}
export type Document = { brand: string; channel: string; phones: string; blocks: Block[] }
export type Snapshot = { doc: Document; revision: string | null; updated?: string; live?: string }
export type Images = Record<string, string>

export function block(id: string, title = '', text = '', image = '', alt = ''): Block {
  return { id, title, text, image, alt, link: '', visible: true }
}

export function starter(): Document {
  return {
    brand: '추지혜 영어', channel: '',
    phones: locations.map(l => l.area + ' · ' + l.academy + '  ' + academyPhones[l.id]).join('\n'),
    blocks: [
      block('cover', '수능 영어\n겨울 정규반', '2027년 1월 개강\n어느 학원에서든 같은 진도로 수업합니다.', 'syntax', '구문 교재 Syntax 표지 시안'),
      block('schedule', '출강 시간표', locations.map(l => [l.area + ' · ' + l.academy, l.day + '  ' + l.time, l.start + ' 개강'].join('　')).join('\n')),
      block('books', '수업 교재', '', 'collection', 'Syntax, Reading, Final 교재 시안'),
      block('calendar', '연간 진도', stages.map((s, i) => (i * 4 + 1) + '–' + (i * 4 + 4) + '월　' + s.name + '　' + s.book).join('\n')),
      block('news', '공지사항', notices[0].title + '\n' + notices[0].body),
    ],
  }
}

export function safeLink(value: string, kakao = false) {
  try {
    const url = new URL(value)
    if (url.protocol !== 'https:' || url.username || url.password) return ''
    if (kakao && !['pf.kakao.com', 'open.kakao.com'].includes(url.hostname)) return ''
    return url.href
  } catch { return '' }
}

export function youtubeId(link: string) {
  const safe = safeLink(link)
  if (!safe) return ''
  const u = new URL(safe)
  const id = u.hostname === 'youtu.be' ? u.pathname.slice(1)
    : ['youtube.com','www.youtube.com','m.youtube.com'].includes(u.hostname)
      ? u.pathname === '/watch' ? u.searchParams.get('v') : u.pathname.match(/^\/(?:shorts|embed|live)\/([^/]+)$/)?.[1]
      : ''
  return id && /^[\w-]{11}$/.test(id) ? id : ''
}

export const gallery = (b: Block) => ['grid2','grid3','slides'].includes(b.kind || '')
export const decoration = (b: Block) => b.kind === 'line' || b.kind === 'space'
export const question = (b: Block) => b.kind === 'faq' || (!b.kind && /^Q[.．]/i.test(b.title))
export const populated = (b: Block) => Boolean(decoration(b) || b.title.trim() || b.text.trim() || b.image || b.photos?.length || b.link)

// Keep each gallery file at blocks[].image for the existing publication policy.
export function flatten(doc: Document): Document {
  return { ...doc, blocks: doc.blocks.flatMap(b => {
    if (!b.photos?.length) return [b]
    const { photos, ...parent } = b
    return [parent, ...photos.map((photo,i) => ({
      ...block(b.id + '-' + i, '', '', photo.image, photo.alt), group:b.id, visible:b.visible,
    }))]
  }) }
}

export function hydrate(doc: Document): Document {
  const blocks = doc.blocks.filter(b => !b.group).map(b => {
    if (!gallery(b) || b.photos) return b
    const photos = doc.blocks.filter(p => p.group === b.id && p.visible === b.visible).map(({image,alt}) => ({image,alt}))
    return { ...b, photos }
  })
  return { ...doc, blocks }
}

export function toPublic(doc: Document): Document {
  const blocks = doc.blocks.filter(b => b.visible && populated(b))
  if (!doc.brand.trim() || !blocks.some(b => !decoration(b))) throw new Error('홈페이지 이름과 공개할 내용을 입력해 주세요.')
  if (doc.channel && !safeLink(doc.channel, true)) throw new Error('카카오톡 채널 또는 오픈채팅 HTTPS 주소를 확인해 주세요.')
  for (const b of blocks) {
    if (b.kind === 'video' && !youtubeId(b.link)) throw new Error('유튜브 영상 주소를 확인해 주세요.')
    if (b.kind === 'button' && (!b.title.trim() || !b.link)) throw new Error('버튼 이름과 링크를 입력해 주세요.')
    if (b.kind === 'faq' && (!b.title.trim() || !b.text.trim())) throw new Error('질문과 답변을 모두 입력해 주세요.')
    if (gallery(b) && !b.photos?.length) throw new Error('사진을 추가하거나 빈 갤러리를 숨겨 주세요.')
    if (b.photos?.some(p => !p.alt.trim())) throw new Error('갤러리 사진마다 이미지 설명을 입력해 주세요.')
    if (b.link && !safeLink(b.link)) throw new Error((b.title || '이미지') + '의 링크는 https://로 시작해야 합니다.')
    if (b.image && !b.alt.trim() && !b.title.trim()) throw new Error('이미지에 제목이나 설명을 추가해 주세요.')
  }
  return { ...doc, blocks }
}

export function reorder(items: Block[], from: number, to: number) {
  if (from === to || !items[from] || !items[to]) return items
  const next = [...items]
  next.splice(to, 0, ...next.splice(from, 1))
  return next
}

export const isAsset = (id: string) => /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(id)

export const imageBucket = 'homepage-images'
export const isFile = (name: string) => name.endsWith('.webp') && isAsset(name.slice(0, -5))

function preview(blob: Blob) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onerror = () => reject(new Error('이미지를 열지 못했습니다.'))
    reader.onload = () => resolve(String(reader.result))
    reader.readAsDataURL(blob)
  })
}

export async function loadImages(db: SupabaseClient, doc: Document) {
  const images: Images = {}
  const ids = new Set(flatten(doc).blocks.map(b => b.image).filter(id => isAsset(id) || isFile(id)))
  await Promise.all([...ids].map(async id => {
    if (isFile(id)) {
      const { data, error } = await db.storage.from(imageBucket).download(id)
      if (error || !data) throw new Error('홈페이지 이미지를 불러오지 못했습니다.')
      images[id] = await preview(data)
      return
    }
    const { data, error } = await db.from('homepage_media').select('data').eq('id', id).single()
    if (error) throw new Error('이미지를 불러오지 못했습니다.')
    images[id] = data.data
  }))
  return images
}

export async function readPublic(db: SupabaseClient): Promise<Document | null> {
  const { data, error } = await db.from('homepage_document').select('body').eq('kind', 'public').maybeSingle()
  if (error) throw new Error('홈페이지를 불러오지 못했습니다.')
  return data?.body ? toPublic(hydrate(data.body)) : null
}

export async function readDraft(db: SupabaseClient): Promise<Snapshot> {
  const owner = await db.from('homepage_editor').select('auth_id').maybeSingle()
  if (owner.error || !owner.data) throw new Error('홈페이지 편집 권한이 있는 계정으로 로그인해 주세요.')
  const { data, error } = await db.from('homepage_document').select('kind,revision,body,updated_at')
  if (error) throw new Error('저장한 내용을 불러오지 못했습니다.')
  const row = data.find(r => r.kind === 'draft')
  const live = data.find(r => r.kind === 'public')
  return { doc: row?.body ? hydrate(row.body) : starter(), revision: row?.revision ?? null, updated: row?.updated_at, live: live?.updated_at }
}

export async function persist(db: SupabaseClient, snapshot: Snapshot, images: Images, publish: boolean, uploaded: Set<string>) {
  const { doc, revision } = snapshot
  const published = publish ? flatten(toPublic(ready(doc))) : null
  const draft = flatten(doc)
  for (const b of draft.blocks) {
    // UUID-only references are immutable images from the previous DB format.
    if (!isFile(b.image) || uploaded.has(b.image)) continue
    const data = images[b.image]
    if (!data?.startsWith('data:image/webp;base64,')) throw new Error('이미지를 다시 선택해 주세요.')
    const bytes = Uint8Array.from(atob(data.split(',')[1]), char => char.charCodeAt(0))
    const { error } = await db.storage.from(imageBucket).upload(b.image, bytes, {
      contentType: 'image/webp', cacheControl: '300', upsert: false,
    })
    if (error) throw new Error('이미지 저장에 실패했습니다. 저장 공간과 연결 상태를 확인해 주세요.')
    uploaded.add(b.image)
  }
  const { data, error } = await db.rpc('save_homepage', { expected: revision, draft, published, publish })
  if (error) throw new Error(error.message.includes('homepage_conflict')
    ? '다른 창에서 저장했습니다. 현재 작업을 복사한 뒤 새로고침해 주세요.'
    : '저장하지 못했습니다. 로그인 상태와 연결을 확인해 주세요.')
  return data as string
}

export function homepageUrl(environment?: string, configured?: string) {
  return safeLink(configured ?? (environment === 'production' ? 'https://chujihye.pages.dev' : ''))
}

export function sampleWarning(doc: Document) {
  if (doc.phones.includes('XXX') || /[ABC]지역/.test(doc.phones)) return '기본 설정에서 예시 학원과 연락처를 수정하거나 지워 주세요.'
  const samples = starter().blocks
  for (const b of doc.blocks.filter(item => item.visible)) {
    if (['syntax', 'collection'].includes(b.image)) return '예시 교재 이미지를 교체하거나 숨겨 주세요.'
    if (/[ABC]지역/.test(b.text) || (b.text && samples.some(item => item.text === b.text))) {
      return (b.title || '공개 항목') + '의 예시 내용을 수정하거나 숨겨 주세요.'
    }
  }
  return ''
}
