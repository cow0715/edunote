'use client'

import { useState } from 'react'
import { ArrowLeft, ArrowRight, Download, LockKeyhole, PenLine, Search } from 'lucide-react'
import type { Item } from '@/components/homepage/studio/catalog'
import { boards, routes, type BoardKind } from './routes'
import type { Answer, AskStatus } from '@/components/homepage/studio/site'

const tabs = {
  replay: [],
  notices: ['필독','모집','학습','자료'],
  resources: ['독해','구문','어휘','모의고사','과제'],
  questions: ['수업','교재','학습','기타'],
}
const locked = {
  notices: [['수강 가이드','필독'],['과제 제출 방법','학습'],['개인별 학습 현황 페이지 활용 방법','학습']],
  resources: [['추세전환_W1_강의 자료','독해'],['추세전환_W1_모의고사 및 해설서','모의고사']],
  replay: [['추세전환_W1_복습 영상','']],
  questions: [],
} as const

export type WebsiteBoard = {
  items: Item[]
  answers: Answer[]
  askStatus: AskStatus
  askOrigin: string
  error?: boolean
  image?: string
  download: (key: string, name: string) => Promise<void>
}

export function SeasonBoard({kind,params,notices,data}:{
  kind:BoardKind; params:URLSearchParams; notices:Item[]; data?:WebsiteBoard
}){
  const [downloadState,setDownloadState]=useState<'idle'|'loading'|'error'>('idle')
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
  const posts=kind==='replay'?[]:resources?published.filter(item=>item.section==='resource')
    :[...notices,...published.filter(item=>item.section==='notice'&&!notices.some(n=>n.id===item.id||n.title===item.title))]
  const categories=[...new Set([...tabs[kind],...posts.map(p=>p.fields?.category).filter((label):label is string=>Boolean(label))])]
  const rows=questions?(data?.answers??[]).map(a=>({...a,date:'',file:'',filename:''}))
    :posts.map(n=>({
      id:n.id,title:n.title,body:n.text,category:n.fields?.category||'공지',date:n.fields?.date,answer:'',
      file:n.fields?.file,filename:n.fields?.filename,
    }))
  rows.push(...locked[kind].map(([title,category],index)=>({
    id:'locked-'+index,title,category,body:'',date:'',answer:'',file:'',filename:'',
  })))
  const selected=rows.find(r=>r.id===id)
  const studentUrl=process.env.HOMEPAGE_STUDENT_URL
  const visible=rows.filter(r=>(!category||category===r.category)&&
    [r.title,r.body,r.answer].join(' ').toLowerCase().includes(query.trim().toLowerCase()))
  const back=href({})
  return <main className="boardPage">
    <div className="pageBand"><h1 tabIndex={-1}>{boards[kind].title}</h1></div>
    <div className="seasonBoard wrap">
    {(id || (kind!=='notices' && kind!=='resources'))&&<a className="return" href={id?back:'/'}><ArrowLeft size={18}/>{id?boards[kind].title:'홈'}</a>}
    {id?<article>
      {selected?<>
        <small>{selected.category}　{selected.date}</small><h2 tabIndex={-1}>{selected.title}</h2>
        {selected.body&&<p>{selected.body}</p>}
        {selected.id.startsWith('locked-')&&<div className="studentAccess">
          {studentUrl?<a className="return" href={studentUrl}>내 수업 로그인 <ArrowRight size={17}/></a>
            : <><p>수강생 전용 · 내 수업 오픈 준비 중</p><a className="return" href={routes.consult}>수강 문의 <ArrowRight size={17}/></a></>}
        </div>}
        {/* eslint-disable-next-line @next/next/no-img-element -- Pages serves the authorized attachment as a local blob. */}
        {data?.image&&<img src={data.image} alt={selected.title}/>}
        {selected.answer&&<><h3>답변</h3><p>{selected.answer}</p></>}
        {selected.file&&data&&<button className="return" disabled={downloadState==='loading'} onClick={async()=>{
          setDownloadState('loading')
          try{await data.download(selected.file||'',selected.filename||selected.title);setDownloadState('idle')}
          catch{setDownloadState('error')}
        }}><Download size={18}/>{downloadState==='loading'?'다운로드 중…':'다운로드'}</button>}
        {downloadState==='error'&&<p role="alert">파일을 열지 못했습니다.</p>}
      </>:<h2 tabIndex={-1}>{!data?"불러오는 중…":"글을 찾을 수 없습니다."}</h2>}
      <div className="boardActions"><a href={back}>목록</a>{id==='season-open'&&<a href={routes.academies+"#schedule"}>시간표 보기 <ArrowRight size={17}/></a>}</div>
    </article>:<>
      <div className="boardTitle">
        {questions&&data?.askStatus==='ready'&&<><a href={data.askOrigin+'/ask/write'}><PenLine size={16}/>질문하기</a><a href={data.askOrigin+'/ask/mine'}>내 질문</a></>}
      </div>
      {questions&&data?.askStatus!=='ready'&&<p className="boardStatus">{data?'온라인 질문 접수 준비 중':'불러오는 중…'}</p>}
      {kind!=='replay'&&<div className="filters">{['',...categories].map(t=><a key={t} aria-current={category===t?'page':undefined} href={href({category:t})}>{t||'전체'}</a>)}</div>}
      <form action={boards[kind].path} method="get" role="search">
        {category&&<input type="hidden" name="category" value={category}/>}
        <input key={query} type="search" name="q" aria-label={questions?'질문 검색':resources?'자료 검색':kind==='replay'?'복습 영상 검색':'공지 검색'} placeholder={questions?'질문 검색':resources?'자료 검색':kind==='replay'?'복습 영상 검색':'공지 검색'} defaultValue={query}/>
        <button aria-label="검색"><Search size={20}/></button>
      </form>
      <div className="boardList">
        {visible.map(r=><a key={r.id} href={href({id:r.id})}><div className="boardRow">{r.category&&<small>{r.category}</small>}{r.id.startsWith('locked-')&&<LockKeyhole className="rowLock" size={16} aria-label="잠금"/>}<strong>{r.title}</strong><ArrowRight className="rowArrow" size={18}/></div>{r.date&&<time>{r.date}</time>}</a>)}
        {!visible.length&&<p role="status">{!data?'불러오는 중…':data.error?'게시글을 불러오지 못했습니다. 새로고침해 주세요.':query||category?'검색 결과가 없습니다.':resources?'공개된 자료가 없습니다.':'등록된 글이 없습니다.'}</p>}
      </div>
      {questions&&<a className="return" href="/consult">수강 문의 <ArrowRight size={17}/></a>}
    </>}
  </div></main>
}
