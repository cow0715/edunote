'use client'

import { useState, useSyncExternalStore, type ReactNode } from 'react'
import { ChevronDown, ChevronLeft, ChevronRight, Search } from 'lucide-react'
import { CARD_CLASS, PRESS_ROW } from '@/app/share/[token]/share-tokens'
import { resourceWeek, type NoticeInfo } from './board-preferences'
import { PublicResourcesLink } from './homepage-links'

type Props = {
  posts: (NoticeInfo & {section: 'notice' | 'resource'})[]
  showPublicResources?: boolean
  feedback: ReactNode
  message: string
  onBack: () => void
  download: (post: NoticeInfo) => ReactNode
  detail: (post: NoticeInfo) => ReactNode
}

const tablet = '(min-width: 48rem)'
function subscribe(update: () => void) {
  const media = window.matchMedia?.(tablet)
  media?.addEventListener('change', update)
  return () => media?.removeEventListener('change', update)
}

function resourceType(post: NoticeInfo) {
  if (post.file) return post.file.type.toUpperCase()
  if (post.link) return '링크'
  return post.images.length ? '이미지' : '글'
}

function normalize(value: string) {
  return value.normalize('NFKC').toLowerCase().replace(/\s+/g, '')
}

export function ResourceLibrary({posts, showPublicResources = false, feedback, message, onBack, download, detail}: Props) {
  const wide = useSyncExternalStore(subscribe, () => window.matchMedia?.(tablet).matches ?? false, () => false)
  const [query, setQuery] = useState('')
  const [week, setWeek] = useState('')
  const [kind, setKind] = useState('')
  const [selected, setSelected] = useState('')

  const rows = feedback == null ? posts.map(post => ({post, week: resourceWeek(post), kind: resourceType(post)})) : []
  const weeks = [...new Set(rows.map(item => item.week))].sort((a,b) => (a ?? Infinity) - (b ?? Infinity))
  const kinds = [...new Set(rows.map(item => item.kind))]
  const term = normalize(query)
  const visible = rows.filter(item => {
    if (week && String(item.week) !== week || kind && item.kind !== kind) return false
    const {title, category, file, text} = item.post
    return !term || [title, category, file?.name, text].some(value => value && normalize(value).includes(term))
  })
  // Mount only one detail. In particular, phones should not fetch hidden images.
  const active = visible.find(item => item.post.id === selected)?.post ?? (wide ? visible[0]?.post : undefined)

  return <main className="mx-auto min-h-dvh w-full max-w-[430px] bg-[var(--share-canvas)] px-4 pt-[max(8px,env(safe-area-inset-top))] pb-[max(24px,env(safe-area-inset-bottom))] text-sm text-[var(--share-ink)] [overflow-wrap:anywhere] md:max-w-[980px] md:px-6">
    <header className="mb-3 flex min-h-12 items-center gap-1">
      <button type="button" aria-label="뒤로가기" className={PRESS_ROW+' -ml-3 grid size-11 place-items-center rounded-full'} onClick={onBack}>
        <ChevronLeft size={24} aria-hidden/>
      </button>
      <h1 className="text-[22px] font-extrabold tracking-tight">자료실</h1>
    </header>
    {feedback ?? (!rows.length ? <p className="py-6 text-center text-[var(--share-muted)]">등록된 자료가 없어요.</p> : <>
      <div className="grid grid-cols-2 gap-2 md:grid-cols-[1fr_144px_144px]">
        <label className="col-span-2 flex min-h-12 items-center gap-2 rounded-xl bg-[var(--share-card)] px-3 focus-within:ring-2 focus-within:ring-[var(--share-blue)] md:col-span-1">
          <Search size={18} className="shrink-0 text-[var(--share-muted)]" aria-hidden/>
          <input type="search" aria-label="자료 검색" placeholder="제목, 파일명, 내용 검색" className="min-h-11 min-w-0 flex-1 bg-transparent text-base outline-none"
            value={query} onChange={e => setQuery(e.target.value)}/>
        </label>
        <select aria-label="주차" className="min-h-11 min-w-0 rounded-xl bg-[var(--share-card)] px-2 text-base" value={week} onChange={e => setWeek(e.target.value)}>
          <option value="">전체 주차</option>
          {weeks.map(value => <option key={String(value)} value={String(value)}>{value === null ? '주차 구분 없음' : value+'주차'}</option>)}
        </select>
        <select aria-label="자료 종류" className="min-h-11 min-w-0 rounded-xl bg-[var(--share-card)] px-2 text-base" value={kind} onChange={e => setKind(e.target.value)}>
          <option value="">전체 종류</option>
          {kinds.map(value => <option key={value}>{value}</option>)}
        </select>
      </div>
      <div className="flex min-h-12 items-center justify-between">
        <span role="status" className="font-semibold text-[var(--share-body)]">자료 {visible.length}개</span>
        {(week || kind || query) && <button type="button" className="min-h-11 font-semibold text-[var(--share-blue-deep)]"
          onClick={() => {setQuery(''); setWeek(''); setKind('')}}>전체 보기</button>}
      </div>
      {message && <p role="alert" className="sticky top-0 z-10 mb-3 rounded-xl bg-[var(--share-red-bg)] p-3 text-[var(--share-red-deep)]">{message}</p>}
      {!visible.length ? <p className="py-6 text-center text-[var(--share-muted)]">조건에 맞는 자료가 없어요.</p> :
        <div className="grid items-start gap-4 md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
          <ul aria-label="자료 목록" className="min-w-0 divide-y divide-[var(--share-line)]">
            {visible.map(({post, week: number, kind: type}) => {
              const open = active?.id === post.id
              return <li key={post.id} className="min-w-0 py-3 first:pt-0">
                <button type="button" aria-label={post.title} aria-expanded={wide ? undefined : open} aria-pressed={wide ? open : undefined}
                  className={PRESS_ROW+' flex min-h-12 w-full items-center justify-between gap-2 rounded-xl px-2 py-2 text-left aria-pressed:bg-[var(--share-blue-bg)]'}
                  onClick={() => setSelected(!wide && open ? '' : post.id)}>
                  <span className="min-w-0">
                    <span className="mb-1 block text-xs text-[var(--share-muted)]">
                      {[number && number+'주차', type, post.date].filter(Boolean).join(' · ')}
                    </span>
                    <strong className={open ? 'text-[15px] text-[var(--share-blue-deep)]' : 'text-[15px]'}>{post.title}</strong>
                  </span>
                  {wide ? <ChevronRight aria-hidden size={17} className="shrink-0"/> :
                    <ChevronDown aria-hidden size={17} className={open ? 'shrink-0 rotate-180' : 'shrink-0'}/>}
                </button>
                {download(post)}
                {!wide && open && <div className="px-2 pt-2">{detail(post)}</div>}
              </li>
            })}
          </ul>
          {wide && active && <article key={active.id} className={CARD_CLASS+' sticky top-4 max-h-[calc(100dvh-2rem)] min-w-0 overflow-y-auto p-5'}>
            <h2 className="mb-2 text-lg font-bold">{active.title}</h2>
            {detail(active)}
          </article>}
        </div>}
    </>)}
    {showPublicResources && feedback == null && <PublicResourcesLink/>}
  </main>
}
