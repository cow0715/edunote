'use client'

import { useState } from 'react'
import { ArrowLeft, ArrowRight, ChevronRight, Download, LockKeyhole, PenLine, Search } from 'lucide-react'
import { postFiles, postLinks } from '../studio/post-media'
import type { Item } from '@/components/homepage/studio/catalog'
import { boards, routes, type BoardKind } from './routes'
import type { Answer } from '@/components/homepage/studio/site'

const tabs = {
  replay: [],
  notices: ['필독','모집','학습','자료'],
  resources: ['독해','구문','어휘','모의고사','과제'],
  questions: ['수업','교재','학습','기타'],
}
export type LockedTitle={id:string;title:string;board:Exclude<BoardKind,'questions'>;family:boolean}

export type WebsiteBoard = {
  items: Item[]
  locked?: LockedTitle[]
  answers: Answer[]
  error?: boolean
  image?: string
  download: (key: string, name: string) => Promise<void>
}

export function SeasonBoard({kind,params,notices,data,band}:{
  kind:BoardKind; params:URLSearchParams; notices:Item[]; data?:WebsiteBoard; band:React.ReactNode
}){
  const [downloadState,setDownloadState]=useState('idle')
  const category=params.get('category')||''
  const query=params.get('q')||''
  const id=params.get('id')
  const resources=kind==='resources'
  const questions=kind==='questions'
  function href(change:Record<string,string|null>){
    const next=new URLSearchParams()
    const fields:Record<string,string|null>={category,q:query,...change}
    for(const [key,value] of Object.entries(fields)) if(value)next.set(key,value)
    return boards[kind].path+(next.size?'?'+next.toString():'')
  }
  const published=data?.items??[]
  const posts=kind==='replay'||resources?published.filter(item=>item.section==='resource'&&(item.fields?.video==='yes')===(kind==='replay'))
    :[...notices,...published.filter(item=>item.section==='notice'&&!notices.some(n=>n.id===item.id||n.title===item.title))]
  const categories=[...new Set([...tabs[kind],...posts.map(p=>p.fields?.category).filter((label):label is string=>Boolean(label))])]
  const rows=questions?(data?.answers??[]).map(a=>({...a,date:''}))
    :posts.map(n=>({
      id:n.id,title:n.title,body:n.text,category:n.fields?.category||'공지',date:n.fields?.date,answer:'',
    }))
  const titles=(data?.locked??[]).filter(r=>r.board===kind&&/^[a-zA-Z0-9_-]{1,160}$/.test(r.id))
  rows.push(...titles.map(t=>({
    id:'locked:'+t.id,title:t.title,category:'',body:'',date:'',answer:'',
  })))
  const selected=rows.find(r=>r.id===id)
  const locked=titles.find(t=>'locked:'+t.id===id)
  const current=!locked&&!questions&&published.find(item=>item.id===id)
  const links=current?postLinks(current):[]
  const files=current?postFiles(current):[]
  const visible=rows.filter(r=>(!category||category===r.category)&&
    [r.title,r.body,r.answer].join(' ').toLowerCase().includes(query.trim().toLowerCase()))
  const back=href({})
  return <main className="boardPage">
    {band}
    <div className="seasonBoard wrap">
    {(id || kind==='replay')&&<a className="return" href={id?back:'/'}><ArrowLeft size={18}/>{id?boards[kind].title:'홈'}</a>}
    {id?<article>
      {selected?<>
        <small>{selected.category}　{selected.date}</small><h2 tabIndex={-1}>{selected.title}</h2>
        {selected.body&&<p>{selected.body}</p>}
        {locked&&<div className="studentAccess">
          <p><LockKeyhole size={16} aria-label="잠금"/> 해당 수업의 학생{locked.family?'과 등록된 학부모':''}만 열람할 수 있습니다.</p>
          <a className="return" href={'https://student.chujihye.com/#board='+locked.id}>학생 로그인 <ArrowRight size={17}/></a>
          {locked.family&&<a className="return" href={'https://parent.chujihye.com/#board='+locked.id}>학부모 로그인 <ArrowRight size={17}/></a>}
          <a className="return" href={routes.consult}>수강 문의 <ArrowRight size={17}/></a>
        </div>}
        {links.map((link,i)=><a key={i} className="return" href={link} target="_blank" rel="noopener noreferrer">{kind==='replay'?'영상 보기':'링크 열기'} {links.length>1&&i+1} <ArrowRight size={17}/></a>)}
        {/* eslint-disable-next-line @next/next/no-img-element -- Pages serves the authorized attachment as a local blob. */}
        {!locked&&data?.image&&<img src={data.image} alt={selected.title}/>}
        {selected.answer&&<><h3>답변</h3><p>{selected.answer}</p></>}
        {data&&files.map(({file,filename})=><button key={file} className="return boardDownload" disabled={downloadState!=='idle'&&downloadState!=='error'} onClick={async()=>{
          setDownloadState(file)
          try{await data.download(file,filename||selected.title);setDownloadState('idle')}
          catch{setDownloadState('error')}
        }}><Download size={18}/>{downloadState===file?'다운로드 중…':'다운로드'}{files.length>1&&' · '+filename}</button>)}
        {downloadState==='error'&&<p role="alert">파일을 열지 못했습니다.</p>}
      </>:<h2 tabIndex={-1}>{!data?"불러오는 중…":"글을 찾을 수 없습니다."}</h2>}
      <div className="boardActions"><a href={back}>목록</a>{id==='season-open'&&<a href={routes.academies+"#schedule"}>시간표 보기 <ArrowRight size={17}/></a>}</div>
    </article>:<>
      {kind!=='replay'&&<div className="filters">{['',...categories].map(t=><a key={t} aria-current={category===t?'page':undefined} href={href({category:t})}>{t||'전체'}</a>)}</div>}
      <form action={boards[kind].path} method="get" role="search">
        {category&&<input type="hidden" name="category" value={category}/>}
        <input key={query} type="search" name="q" aria-label={questions?'질문 검색':resources?'자료 검색':kind==='replay'?'복습 영상 검색':'공지 검색'} placeholder={questions?'질문 검색':resources?'자료 검색':kind==='replay'?'복습 영상 검색':'공지 검색'} defaultValue={query}/>
        <button aria-label="검색"><Search size={20}/></button>
      </form>
      {questions&&<div className="boardTitle">
        <a href="https://chujihye.com/ask/mine">내 질문<ChevronRight size={16} aria-hidden/></a>
        <a className="askWrite" href="https://chujihye.com/ask/write"><PenLine size={16} aria-hidden/>질문하기</a>
      </div>}
      {data?.error&&visible.length>0&&<p role="status">일부 게시글을 불러오지 못했습니다.</p>}
      <div className="boardList">
        {visible.map(r=><a key={r.id} href={href({id:r.id})}><div className="boardRow">{r.category&&<small>{r.category}</small>}{r.id.startsWith('locked:')&&<LockKeyhole className="rowLock" size={16} aria-label="잠금"/>}<strong>{r.title}</strong><ArrowRight className="rowArrow" size={18}/></div>{r.date&&<time>{r.date}</time>}</a>)}
        {!visible.length&&<p role="status">{!data?'불러오는 중…':data.error?'게시글을 불러오지 못했습니다. 새로고침해 주세요.':query||category?'검색 결과가 없습니다.':resources?'공개된 자료가 없습니다.':'등록된 글이 없습니다.'}</p>}
      </div>
    </>}
  </div></main>
}
