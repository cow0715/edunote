'use client'
import {usePortalPreview} from './portal-preview'
import { ActionControl } from '@/components/ui/interaction'
import { ViewStatus } from '@/components/ui/view-status'
import { Input as FieldInput } from '@/components/ui/input'

import Image from 'next/image'
import { useCallback, useEffect, useRef, useState } from 'react'
import { ArrowUpRight, ChevronLeft, ChevronRight, Download, FolderOpen, Megaphone, Pin, X } from 'lucide-react'
import { Dialog, DialogClose, DialogContent, DialogTitle } from '@/components/ui/dialog'
import { CARD_CLASS, PRESS_ROW } from '@/app/share/[token]/share-tokens'
import { autoNotice, markRead, noticeFingerprint, wasRead, type NoticeInfo } from './board-preferences'
import { takeDestination } from './board-destination'
import { ResourceLibrary } from './resource-library'

type Post = NoticeInfo & {section:'notice'|'resource'; fingerprint?:string; unread?:boolean}
type Feed = {status: number; posts: Post[]}
function boardUrl(path:string) {
  return process.env.NODE_ENV==='development' && path.startsWith('/api/share/') &&
    !path.startsWith('/api/share/board') && typeof window!=='undefined' &&
    new URLSearchParams(window.location.search).get('preview')==='own' ? path+'?preview=own' : path
}
const loading: Feed = {status: 0, posts: []}
type BoardProps = {
  guardianToken?:string
  readerKey?:string
  allowAuto?:boolean
  onResources?:()=>void
  resources?:boolean
  backLabel?:string
  onBack?:()=>void
}

// A change of reader, child or screen discards all private content, including outstanding requests.
export function CourseBoard({guardianToken,...props}:BoardProps) {
  const preview=usePortalPreview()
  if(preview)return <CourseTextBoard posts={preview.posts} resources={props.resources} backLabel={props.backLabel} onBack={props.onBack} onResources={props.onResources}/>
  const student = guardianToken === undefined
  const base = student ? '/api/share/board' : '/api/share/' + encodeURIComponent(guardianToken) + '/board'
  return <Board key={JSON.stringify([base,props.readerKey,props.resources])} base={base} student={student} {...props}/>
}

// A text-only board can reuse the same list, dialogs and search without a reader or API.
export type BoardText = Pick<Post, 'id' | 'section' | 'title' | 'date' | 'category' | 'pinned' | 'text'> & Partial<Pick<Post,'file'|'extraFiles'>> & {linkCount?:number;imageCount?:number}

export function CourseTextBoard({posts, resources, backLabel, onBack, onResources}: {
  posts: readonly BoardText[]
} & Pick<BoardProps, 'backLabel' | 'resources' | 'onBack' | 'onResources'>) {
  const local: Feed = {
    status: 200,
    posts: posts.map(({id, section, title, date, category, pinned, text, file=null, extraFiles, linkCount, imageCount}) =>
      ({id, section, title, date, category, pinned, text, file, extraFiles, linkCount, imageCount, images: [], link: ''})),
  }
  return <Board base={null} student={false} local={local} resources={resources} backLabel={backLabel} onBack={onBack} onResources={onResources}/>
}

type Source = {base: string; student: boolean; local?: never} | {base: null; student: false; local: Feed}
function Board({base,student,local,readerKey='',allowAuto=false,onResources,resources,backLabel,onBack}:BoardProps & Source) {
  const [remote, setFeed] = useState<Feed>(loading)
  const feed = local ?? remote
  const [direct,setDirect]=useState('')
  const destination=feed.posts.find(p=>p.id===direct)
  const [search,setSearch]=useState('')
  const [opened, setOpened] = useState(false)
  const [expanded, setExpanded] = useState('')
  const prompted = useRef(false)
  const [failedImages,setFailedImages]=useState<string[]>([])
  const trigger = useRef<HTMLButtonElement | null>(null)
  const [busy, setBusy] = useState('')
  const [message, setMessage] = useState('')
  const request = useRef<AbortController | null>(null)

  const refresh = useCallback(async (info = '') => {
    if (base === null) return
    request.current?.abort()
    const controller = new AbortController()
    request.current = controller
    setBusy('')
    setMessage(info)
    setFeed(loading)
    if (document.hidden || !navigator.onLine) {
      setFeed({status: 503, posts: []})
      return
    }
    try {
      const res = await fetch(boardUrl(base), {cache: 'no-store', signal: controller.signal, referrerPolicy: 'no-referrer'})
      const posts: Post[] = res.ok ? (await res.json()).posts : []
      if (controller.signal.aborted) return
      if (!Array.isArray(posts)) throw new Error()
      const items=await Promise.all(posts.map(async post=>{
        if (resources || post.section!=='notice') return post
        const fingerprint=await noticeFingerprint(post,readerKey)
        return {...post,fingerprint,unread:!!fingerprint && !wasRead(fingerprint)}
      }))
      if (!controller.signal.aborted) setFeed({status: res.status,posts:items})
    } catch {
      if (!controller.signal.aborted) setFeed({status: 503, posts: []})
    }
  }, [base,readerKey,resources])

  useEffect(() => {
    if (base === null) return
    function clear() {
      request.current?.abort()
      setFeed(navigator.onLine ? loading : {status: 503, posts: []})
      setDirect('')
      setExpanded('')
      setOpened(false)
      setFailedImages([])
      setMessage('')
      setBusy('')
    }
    function resume() {
      if (!document.hidden && navigator.onLine) void refresh()
      else clear()
    }
    function restore(event: PageTransitionEvent) { if (event.persisted) resume() }
    // A hidden page can return from the back-forward cache under a different session.
    document.addEventListener('visibilitychange', resume)
    window.addEventListener('pagehide', clear)
    window.addEventListener('pageshow', restore)
    window.addEventListener('online', resume)
    window.addEventListener('offline', clear)
    window.addEventListener('focus', resume)
    window.addEventListener('popstate', resume)
    const start = window.setTimeout(resume, 0)
    return () => {
      window.clearTimeout(start)
      request.current?.abort()
      document.removeEventListener('visibilitychange', resume)
      window.removeEventListener('pagehide', clear)
      window.removeEventListener('pageshow', restore)
      window.removeEventListener('online', resume)
      window.removeEventListener('offline', clear)
      window.removeEventListener('focus', resume)
      window.removeEventListener('popstate', resume)
    }
  }, [base, refresh])

  useEffect(()=>{
    if(!base||resources||feed.status!==200)return
    function follow(){
      const id=takeDestination()
      if(!id)return
      prompted.current=true
      setOpened(false)
      setDirect(id)
    }
    const timer=window.setTimeout(follow,0)
    window.addEventListener('hashchange',follow)
    return ()=>{window.clearTimeout(timer);window.removeEventListener('hashchange',follow)}
  },[base,resources,feed.status])
  useEffect(()=>{
    if(destination?.fingerprint) markRead(destination.fingerprint)
  },[destination])

  const notices = feed.posts.filter(p=>p.section==='notice')
  const query=search.trim().toLowerCase()
  const matching=notices.filter(post=>!query||[post.title,post.category,post.text].some(text=>text?.toLowerCase().includes(query)))
  const selected = notices.find(p=>p.id===expanded)
  const important = notices.find(p=>p.unread && autoNotice(p))
  // Only show an explicitly marked notice once. Never cover another dialog, e.g. first-time PWA installation.
  useEffect(()=>{
    if (!allowAuto || resources || opened || !important || prompted.current) return
    let observer:MutationObserver|undefined
    function show() {
      if (prompted.current || document.hidden || !navigator.onLine || !important) return
      if (document.querySelector('[role=dialog]')) {
        if (!observer) {
          observer=new MutationObserver(show)
          observer.observe(document.body,{childList:true,subtree:true})
        }
        return
      }
      observer?.disconnect()
      prompted.current=true
      setExpanded(important.id)
      setOpened(true)
    }
    const timer=window.setTimeout(show,650)
    return ()=>{window.clearTimeout(timer);observer?.disconnect()}
  },[important,opened,allowAuto,resources])

  useEffect(()=>{
    if (opened && selected?.fingerprint) markRead(selected.fingerprint)
  },[opened,selected])

  function open(button:HTMLButtonElement, id='') {
    prompted.current=true
    trigger.current=button
    setOpened(true)
    setExpanded(id)
    void refresh()
  }

  function select(id:string) {
    setFeed(prev=>({...prev,posts:prev.posts.map(p=>p.id===expanded?{...p,unread:false}:p)}))
    setExpanded(id)
    setMessage('')
  }

  function removed() {
    setExpanded('')
    void refresh('게시물이 변경됐어요. 목록을 다시 확인해 주세요.')
  }

  async function download(filename: string, href: string) {
    const current = request.current
    if (base === null || !current || busy) return
    setBusy(href)
    setMessage('')
    try {
      const result = await fetch(boardUrl(href), {cache: 'no-store', signal: current.signal, referrerPolicy: 'no-referrer'})
      if (current.signal.aborted) return
      if (result.status === 404) return removed()
      if (result.status === 401 || result.status === 403) {
        setFeed({status: result.status, posts: []})
        return
      }
      if (!result.ok) throw new Error()
      const blob = await result.blob()
      if (current.signal.aborted) return
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = filename
      document.body.append(link)
      link.click()
      link.remove()
      window.setTimeout(() => URL.revokeObjectURL(url), 1000)
    } catch {
      if (!current.signal.aborted) setMessage('파일을 받지 못했어요. 다시 시도해 주세요.')
    } finally {
      if (!current.signal.aborted) setBusy('')
    }
  }

  const status = feed.status
  const feedback = status === 200 ? null : <div className="flex min-h-11 items-center justify-between gap-2 text-sm text-[var(--share-muted)]" role="status">
    {status === 0 ? '불러오는 중…' : status === 401 ?
      <ActionControl className="min-h-11 font-semibold text-[var(--share-blue-deep)]" onClick={() => window.location.reload()}>다시 로그인하기</ActionControl>
      : status === 403 ? '현재 수강 중인 반을 확인해 주세요.' : <>
        <span>목록을 불러오지 못했어요.</span>
        <ActionControl className="min-h-11 shrink-0 font-bold text-[var(--share-blue-deep)]" onClick={() => void refresh()}>다시 시도</ActionControl>
      </>}
  </div>

  const path=(post:NoticeInfo)=>base+'/'+encodeURIComponent(post.id)+'/'
  function attachment(post:NoticeInfo) {
    return post.file && [post.file, ...(post.extraFiles ?? [])].map((file, index) => {
      const href = path(post) + (index ? 'file-' + index : 'file')
      if (!base) return <p key={href} className="py-2 font-semibold">{file.name} · 미리보기 전용</p>
      return <ActionControl treatment="row" key={href} type="button" disabled={!!busy} onClick={()=>void download(file.name, href)}
      aria-label={file.name+' 내려받기'} className="mt-2 flex min-h-12 w-full items-center gap-2 rounded-xl bg-[var(--share-box)] px-3 py-2 text-left text-sm disabled:opacity-60">
      <b className="text-xs text-[var(--share-blue-deep)]">{file.type.toUpperCase()}</b>
      <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{file.name}</span>
      {busy===href?'받는 중…':<Download className="shrink-0" size={18} aria-hidden/>}
      </ActionControl>
    })
  }
  function detail(post:NoticeInfo) {
    return <div className="grid min-w-0 grid-cols-1 gap-3 py-2 text-[15px] leading-relaxed [overflow-wrap:anywhere]">
      {!!post.linkCount && <p>링크 {post.linkCount}개 · 미리보기에서는 열 수 없어요.</p>}
      {!!post.imageCount && <p>이미지 {post.imageCount}개 · 미리보기 전용</p>}
      {post.link && [post.link, ...(post.extraLinks ?? [])].map((link,i) => <a key={i} href={link} target="_blank" rel="noopener noreferrer" className="flex min-h-12 items-center justify-between gap-2 rounded-xl bg-[var(--share-blue-bg)] px-3 font-semibold text-[var(--share-blue-deep)]">
        링크 열기 {post.extraLinks?.length ? i+1 : null} <ArrowUpRight aria-hidden size={16}/></a>)}
      {post.text && <p className="whitespace-pre-wrap">{post.text}</p>}
      {post.images.map(img=>{
        const key=post.id+'/'+img.asset
        // Tablets reselect the first resource after a refresh. Don't retry a missing image indefinitely.
        if (failedImages.includes(key)) return <ActionControl key={key} className="min-h-11 text-sm font-bold text-[var(--share-blue-deep)]"
          onClick={()=>{setFailedImages(list=>list.filter(k=>k!==key));void refresh()}}>이미지 다시 불러오기</ActionControl>
        return <Image unoptimized key={key} width={700} height={500} className="h-auto w-full rounded-xl" alt={img.alt}
          src={boardUrl(path(post)+img.asset)} onError={()=>{setFailedImages(list=>[...list,key]);removed()}} referrerPolicy="no-referrer"/>
      })}
      {resources && !post.file && !post.link && !post.linkCount && !post.imageCount && !post.images.length && !post.text.trim() && <p role="status">등록된 파일이나 링크가 없어요. 선생님께 확인해 주세요.</p>}
    </div>
  }
  if (resources && onBack) return <ResourceLibrary backLabel={backLabel} showPublicResources={student} posts={feed.posts.filter(p=>p.section==='resource')}
    feedback={feedback} message={message} onBack={onBack} download={attachment} detail={detail}/>

  function row(post:Post, preview=false) {
    const active=!preview&&post.id===expanded
    return <ActionControl treatment="row" key={post.id} type="button" onClick={e=>preview?open(e.currentTarget,post.id):select(post.id)}
      aria-current={active?'true':undefined}
      className={PRESS_ROW+' flex min-h-12 w-full items-center gap-2 py-2 text-left '+(preview?'border-t border-[var(--share-line)]':'rounded-xl px-3 aria-current:bg-[var(--share-blue-bg)]')}>
      {post.unread&&!active&&<span className="size-1.5 shrink-0 rounded-full bg-[var(--share-blue)]"><span className="sr-only">읽지 않음</span></span>}
      {post.pinned&&<Pin size={13} aria-label="고정" className="shrink-0 text-[var(--share-blue-deep)]"/>}
      <span className={'min-w-0 flex-1 [overflow-wrap:anywhere] '+(preview?'truncate':'')+(post.unread||active?' font-bold':'')}>{post.title}</span>
      {post.date&&<span className="text-xs tabular-nums text-[var(--share-muted)]">{post.date.slice(5).replace('-', '.')}</span>}
      <ChevronRight aria-hidden size={16} className="shrink-0 text-[var(--share-muted)]"/>
    </ActionControl>
  }
  const emptyNews=!feedback&&!notices.length&&!opened
  if((emptyNews||status===0)&&!onResources&&!direct&&!opened)return null
  return <section aria-label="수업 소식" className={CARD_CLASS+' min-w-0 px-4 py-2 text-sm'}>
    {!emptyNews&&<><div className="flex items-center justify-between gap-3">
      <h2 className="flex items-center gap-2 text-[15px] font-extrabold"><Megaphone size={17} aria-hidden/>공지사항</h2>
      <ActionControl className="min-h-11 px-1 font-semibold text-[var(--share-muted)]" onClick={e=>open(e.currentTarget)} aria-label="공지사항 전체 보기">전체 보기</ActionControl>
    </div>
    {feedback??(notices.length?notices.slice(0,2).map(post=>row(post,true)):<ViewStatus className="pb-3 text-[var(--share-muted)]">등록된 공지가 없어요.</ViewStatus>)}
    </>}
    {onResources&&<ActionControl treatment="surface" type="button" className={PRESS_ROW+' flex min-h-12 w-full items-center gap-2 border-t border-[var(--share-line)] font-bold'} onClick={onResources}>
      <FolderOpen aria-hidden size={17}/>자료실 <ChevronRight className="ml-auto" aria-hidden size={16}/>
    </ActionControl>}
    <Dialog open={!!direct} onOpenChange={show=>{if(!show)setDirect('')}}>
      <DialogContent aria-describedby={undefined} className="max-h-[88dvh] overflow-y-auto [overflow-wrap:anywhere]">
        <DialogTitle className="pr-7">{destination?.title??'게시글을 열 수 없어요'}</DialogTitle>
        {destination?<>{detail(destination)}{attachment(destination)}</>:
          <p>현재 계정에 공개된 글이 아니거나 게시가 종료됐어요. 로그인 계정과 수강 반을 확인해 주세요.</p>}
        {message&&<p role="status">{message}</p>}
      </DialogContent>
    </Dialog>
    <Dialog open={opened} onOpenChange={value=>{if(!value){setOpened(false);setSearch('');select('')}}}>
      <DialogContent showCloseButton={false} aria-describedby={undefined}
        onCloseAutoFocus={e=>{if(trigger.current){e.preventDefault();trigger.current.focus({preventScroll:true});trigger.current=null}}}
        className="top-auto bottom-0 flex max-h-[88dvh] w-full max-w-[520px] translate-y-0 flex-col gap-0 overflow-hidden rounded-t-[26px] rounded-b-none border-0 bg-[var(--share-card)] p-0 pb-[env(safe-area-inset-bottom)] text-[var(--share-ink)] data-[state=open]:slide-in-from-bottom md:top-1/2 md:bottom-auto md:h-[min(75dvh,680px)] md:w-[92vw] md:max-w-[920px] md:-translate-y-1/2 md:rounded-b-[20px] md:pb-0 md:data-[state=open]:slide-in-from-bottom-0">
        <div className="flex min-h-14 items-center gap-2 border-b border-[var(--share-line)] px-5">
          {selected&&<ActionControl treatment="icon" className="-ml-2 grid size-11 place-items-center md:hidden" aria-label="공지 목록으로" onClick={()=>select('')}><ChevronLeft size={20}/></ActionControl>}
          <DialogTitle className="text-xl font-bold">공지사항</DialogTitle>
          <DialogClose aria-label="닫기" className="-mr-2 ml-auto grid size-11 place-items-center"><X size={20}/></DialogClose>
        </div>
        {message&&<p role="status" className="px-5 pt-3 text-sm">{message}</p>}
        {feedback?<div className="p-5">{feedback}</div>:!notices.length?<ViewStatus className="p-5 text-sm">등록된 공지가 없어요.</ViewStatus>:
          <div className="grid min-h-0 flex-1 grid-cols-1 overflow-hidden md:grid-cols-[40%_minmax(0,1fr)]">
            <div className={(selected?'hidden md:block ':'')+'overflow-y-auto overscroll-contain p-4 text-[15px] md:border-r md:border-[var(--share-line)]'}>
              <FieldInput type="search" aria-label="공지 검색" value={search} placeholder="제목, 분류, 내용 검색" onChange={e=>{setSearch(e.target.value);select('')}}
                className="mb-2 min-h-12 w-full rounded-xl bg-[var(--share-box)] px-4 text-base"/>
              <p role="status" className="px-3 py-2 text-xs font-semibold text-[var(--share-muted)]">{matching.length?'공지 '+matching.length+'개 · 읽지 않음 '+matching.filter(post=>post.unread).length+'개':'일치하는 공지가 없어요.'}</p>
              {matching.map(post=>row(post))}
            </div>
            {selected?<article key={selected.id} className="min-h-0 overflow-y-auto overscroll-contain px-5 py-5 [overflow-wrap:anywhere] md:px-7">
              <p className="mb-2 flex gap-2 text-xs text-[var(--share-muted)]">
                {selected.category&&<b>{selected.category}</b>}<time dateTime={selected.date}>{selected.date}</time>
              </p>
              <h3 className="mb-2 text-lg font-extrabold">{selected.title}</h3>
              {detail(selected)}
              {attachment(selected)}
            </article>:<p className="hidden place-self-center text-sm text-[var(--share-muted)] md:block">왼쪽 목록에서 공지를 선택하세요.</p>}
          </div>}
      </DialogContent>
    </Dialog>
  </section>
}
