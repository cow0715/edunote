'use client'
import { ActionControl, AlertMessage } from '@/components/ui/interaction'
import { RecordEmpty } from './record-empty'
import { LearnerBack } from './learner-back'
import { Input as FieldInput } from '@/components/ui/input'
import { NativeSelect } from '@/components/ui/native-select'

import { useState, useSyncExternalStore, type ReactNode } from 'react'
import { ChevronDown, ChevronRight, Search, FileText, ImageIcon, Link2 } from 'lucide-react'
import { CARD_CLASS, PRESS_ROW } from '@/app/share/[token]/share-tokens'
import { resourceWeek, type NoticeInfo } from './board-preferences'
import { PublicResourcesLink } from './homepage-links'

type Props = {
  posts: (NoticeInfo & {section: 'notice' | 'resource'})[]
  showPublicResources?: boolean
  feedback: ReactNode
  message: string
  backLabel?:string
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

function resourceTypes(post: NoticeInfo) {
  const types = new Set<string>()
  if (post.file) types.add(post.file.type.toUpperCase())
  for (const file of post.extraFiles ?? []) types.add(file.type.toUpperCase())
  if (post.link || post.linkCount) types.add('링크')
  if (post.images.length || post.imageCount) types.add('이미지')
  return types.size ? [...types] : ['글']
}

function normalize(value: string) {
  return value.normalize('NFKC').toLowerCase().replace(/\s+/g, '')
}

export function ResourceLibrary({backLabel,posts, showPublicResources = false, feedback, message, onBack, download, detail}: Props) {
  const wide = useSyncExternalStore(subscribe, () => window.matchMedia?.(tablet).matches ?? false, () => false)
  const [query, setQuery] = useState('')
  const [week, setWeek] = useState('')
  const [kind, setKind] = useState('')
  const [selected, setSelected] = useState('')

  const rows = feedback == null ? posts.map(post => ({post, week: resourceWeek(post), types: resourceTypes(post)})) : []
  const weeks = [...new Set(rows.map(item => item.week))].sort((a,b) => (a ?? Infinity) - (b ?? Infinity))
  const kinds = [...new Set(rows.flatMap(item => item.types))]
  const term = normalize(query)
  const visible = rows.filter(item => {
    if (week && String(item.week) !== week || kind && !item.types.includes(kind)) return false
    const {title, category, file, text} = item.post
    return !term || [title, category, file?.name, ...(item.post.extraFiles ?? []).map(f => f.name), text].some(value => value && normalize(value).includes(term))
  })
  // Mount only one detail. In particular, phones should not fetch hidden images.
  const active = visible.find(item => item.post.id === selected)?.post ?? (wide ? visible[0]?.post : undefined)

  return <main className="learner-app mx-auto min-h-dvh w-full max-w-[430px] bg-[var(--share-canvas)] px-4 pt-[max(8px,env(safe-area-inset-top))] pb-[max(24px,env(safe-area-inset-bottom))] text-sm text-[var(--share-ink)] [overflow-wrap:anywhere] md:max-w-[980px] md:px-6">
    <header className="mb-5 grid gap-1">
      <LearnerBack label={backLabel??'뒤로가기'} onBack={onBack}/>
      <h1 className="text-[27px] font-bold tracking-tight">자료실</h1>
    </header>
    {feedback ?? (!rows.length ? <RecordEmpty title="등록된 자료가 없어요.">선생님이 자료를 올리면 주차별로 확인할 수 있어요.</RecordEmpty> : <>
      {kinds.length===1&&weeks.length>1&&<div role="group" aria-label="최근 주차 자료" className="mb-4 grid grid-cols-3 gap-2">
        {weeks.filter(w=>w!==null).slice(-3).map(w=><ActionControl type="button" key={w} aria-pressed={week===String(w)}
          onClick={()=>setWeek(week===String(w)?'':String(w))}
          className="grid gap-1 rounded-panel bg-[var(--share-card)] p-4 text-left text-[15px] aria-pressed:bg-[var(--share-blue-solid)] aria-pressed:text-[var(--share-on-solid)]">
          <FileText size={18} aria-hidden/><strong>{w}주차</strong><span className="text-xs">자료 {rows.filter(r=>r.week===w).length}개</span>
        </ActionControl>)}
      </div>}
      {kinds.length>1&&<div role="group" aria-label="종류별 자료" className="mb-4 grid grid-cols-3 gap-2 md:grid-cols-5">
        {kinds.map(type=>{
          const Icon=type==='링크'?Link2:type==='이미지'?ImageIcon:FileText
          return <ActionControl key={type} type="button" aria-pressed={type===kind}
            className="grid gap-1 rounded-panel bg-[var(--share-card)] p-4 text-left text-[15px] aria-pressed:bg-[var(--share-blue-solid)] aria-pressed:text-[var(--share-on-solid)]"
            onClick={()=>setKind(type===kind?'':type)}>
            <Icon size={18} aria-hidden/><strong>{type}</strong>
            <span className="text-xs">전체 {rows.filter(r=>r.types.includes(type)).length}개</span>
          </ActionControl>
        })}
      </div>}
      <div className="grid grid-cols-2 gap-2 md:grid-cols-[1fr_144px_144px]">
        <label className="col-span-2 flex min-h-14 items-center gap-2 rounded-2xl bg-[var(--share-card)] px-3 focus-within:ring-2 focus-within:ring-[var(--share-blue)] md:col-span-1">
          <Search size={18} className="shrink-0 text-[var(--share-muted)]" aria-hidden/>
          <FieldInput type="search" aria-label="자료 검색" placeholder="제목, 파일명, 내용 검색" className="min-h-11 min-w-0 flex-1 bg-transparent text-base outline-none"
            value={query} onChange={e => setQuery(e.target.value)}/>
        </label>
        <NativeSelect aria-label="주차" className="min-h-11 min-w-0 rounded-xl bg-[var(--share-card)] px-2 text-base" value={week} onChange={e => setWeek(e.target.value)}>
          <option value="">전체 주차</option>
          {weeks.map(value => <option key={String(value)} value={String(value)}>{value === null ? '주차 구분 없음' : value+'주차'}</option>)}
        </NativeSelect>
        <NativeSelect aria-label="자료 종류" className="min-h-11 min-w-0 rounded-xl bg-[var(--share-card)] px-2 text-base" value={kind} onChange={e => setKind(e.target.value)}>
          <option value="">전체 종류</option>
          {kinds.map(value => <option key={value}>{value}</option>)}
        </NativeSelect>
      </div>
      <div className="flex min-h-12 items-center justify-between">
        <span role="status" className="font-semibold text-[var(--share-body)]">자료 {visible.length}개</span>
        {(week || kind || query) && <ActionControl type="button" className="min-h-11 font-semibold text-[var(--share-blue-deep)]"
          onClick={() => {setQuery(''); setWeek(''); setKind('')}}>전체 보기</ActionControl>}
      </div>
      {message && <AlertMessage className="sticky top-0 z-10 mb-3 rounded-xl bg-[var(--share-red-bg)] p-3 text-[var(--share-red-deep)]">{message}</AlertMessage>}
      {!visible.length ? <p className="py-6 text-center text-[var(--share-muted)]">조건에 맞는 자료가 없어요.</p> :
        <div className="grid items-start gap-4 md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
          <ul aria-label="자료 목록" className="min-w-0 divide-y divide-[var(--share-line-strong)] rounded-panel bg-[var(--share-card)] px-3 py-4">
            {visible.map(({post, week: number, types}) => {
              const type = kind || types[0]
              const open = active?.id === post.id
              return <li key={post.id} className="min-w-0 py-3 first:pt-0">
                <ActionControl type="button" aria-label={post.title} aria-expanded={wide ? undefined : open} aria-pressed={wide ? open : undefined}
                  className={PRESS_ROW+' flex min-h-12 w-full items-center justify-between gap-2 rounded-xl px-2 py-2 text-left aria-pressed:bg-[var(--share-blue-bg)]'}
                  onClick={() => setSelected(!wide && open ? '' : post.id)}>
                  <span className="learner-icon" data-tone={type==='링크'?'time':type==='이미지'?'words':'study'} aria-hidden>
                    {type==='링크'?<Link2 size={20}/>:type==='이미지'?<ImageIcon size={20}/>:<FileText size={20}/>}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="mb-1 block text-xs text-[var(--share-muted)]">
                      {[number && number+'주차', ...types].filter(Boolean).join(' · ')}
                      {post.date && <span className="block tabular-nums">{post.date}</span>}
                    </span>
                    <strong className={open ? 'text-[16px] text-[var(--share-blue-deep)]' : 'text-[16px]'}>{post.title}</strong>
                  </span>
                  {wide ? <ChevronRight aria-hidden size={17} className="shrink-0"/> :
                    <ChevronDown aria-hidden size={17} className={open ? 'shrink-0 rotate-180' : 'shrink-0'}/>}
                </ActionControl>
                {!wide && download(post)}
                {!wide && open && <div className="px-2 pt-2">{detail(post)}</div>}
              </li>
            })}
          </ul>
          {wide && active && <article key={active.id} className={CARD_CLASS+' sticky top-4 max-h-[calc(100dvh-2rem)] min-w-0 overflow-y-auto p-5'}>
            <h2 className="mb-2 text-lg font-bold">{active.title}</h2>
            {download(active)}
            {detail(active)}
          </article>}
        </div>}
    </>)}
    {showPublicResources && feedback == null && <PublicResourcesLink/>}
  </main>
}
