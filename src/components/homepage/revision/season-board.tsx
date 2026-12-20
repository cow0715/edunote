/* eslint-disable @next/next/no-html-link-for-pages -- Cloudflare Pages serves these standalone routes. */
'use client'

import { useState } from 'react'
import { ArrowLeft, ArrowRight, Download, PenLine, Search } from 'lucide-react'
import type { Item } from '@/components/homepage/studio/catalog'
import type { Answer, AskStatus } from '@/components/homepage/studio/site'

const tabs = {
  notices: ['필독','모집','학습','자료'],
  resources: ['독해','구문','어휘','모의고사','과제'],
  questions: ['수업','교재','학습','기타'],
}
const titles = { notices:'공지사항', resources:'자료실', questions:'질문과 답변' }
export type BoardKind = keyof typeof tabs
export function boardKind(value:string|null): BoardKind|null {
  return value==='resources'||value==='notices'||value==='questions'?value:null
}
export const studentLinks = ['notices','resources','questions']
  .map(route=>'/teacher?board='+route)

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
  const grade=['1','2','3'].includes(params.get('grade')||'')?params.get('grade'):null
  const category=params.get('category')||''
  const query=params.get('q')||''
  const id=params.get('id')
  const resources=kind==='resources'
  const questions=kind==='questions'
  function href(change:Record<string,string|null>){
    const next=new URLSearchParams({board:kind})
    const fields:Record<string,string|null>={grade:resources?grade:null,category,q:query,...change}
    for(const [key,value] of Object.entries(fields)) if(value)next.set(key,value)
    return '/teacher?'+next.toString()
  }
  const published=data?.items??[]
  const posts=resources?published.filter(item=>item.section==='resource')
    :[...notices,...published.filter(item=>item.section==='notice'&&!notices.some(n=>n.id===item.id||n.title===item.title))]
  const categories=[...new Set([...tabs[kind],...posts.map(p=>p.fields?.category).filter((label):label is string=>Boolean(label))])]
  const rows=questions?(data?.answers??[]).map(a=>({...a,date:'',file:'',filename:''}))
    :posts.filter(item=>!resources||!grade||(item.fields?.grade??'').replace(/^고/,'')===grade).map(n=>({
      id:n.id,title:n.title,body:n.text,category:n.fields?.category||'공지',date:n.fields?.date,answer:'',
      file:n.fields?.file,filename:n.fields?.filename,
    }))
  const selected=rows.find(r=>r.id===id)
  const visible=rows.filter(r=>(!category||category===r.category)&&
    [r.title,r.body,r.answer].join(' ').toLowerCase().includes(query.trim().toLowerCase()))
  const back=href({})
  return <main className="seasonBoard wrap">
    <a className="return" href={id?back:'/'}><ArrowLeft size={18}/>{id?titles[kind]:'홈'}</a>
    {id?<article>
      {selected?<>
        <small>{selected.category}　{selected.date}</small><h1 tabIndex={-1}>{selected.title}</h1>
        <p>{selected.body}</p>
        {/* eslint-disable-next-line @next/next/no-img-element -- Pages serves the authorized attachment as a local blob. */}
        {data?.image&&<img src={data.image} alt={selected.title}/>}
        {selected.answer&&<><h3>답변</h3><p>{selected.answer}</p></>}
        {selected.file&&data&&<button className="return" disabled={downloadState==='loading'} onClick={async()=>{
          setDownloadState('loading')
          try{await data.download(selected.file||'',selected.filename||selected.title);setDownloadState('idle')}
          catch{setDownloadState('error')}
        }}><Download size={18}/>{downloadState==='loading'?'다운로드 중…':'다운로드'}</button>}
        {downloadState==='error'&&<p role="alert">파일을 열지 못했습니다.</p>}
      </>:<h1 tabIndex={-1}>{!data?"불러오는 중…":"글을 찾을 수 없습니다."}</h1>}
      <div className="boardActions"><a href={back}>목록</a>{id==='season-open'&&<a href="/#schedule">시간표 보기 <ArrowRight size={17}/></a>}</div>
    </article>:<>
      <div className="boardTitle"><h1 tabIndex={-1}>{titles[kind]}</h1>
        {questions&&data?.askStatus==='ready'&&<><a href={data.askOrigin+'/ask/write'}><PenLine size={16}/>질문하기</a><a href={data.askOrigin+'/ask/mine'}>내 질문</a></>}
      </div>
      {resources&&posts.some(p=>p.fields?.grade)&&<nav aria-label="학년" className="grades">
        {['3','2','1'].map(g=><a key={g} aria-current={grade===g?'page':undefined} href={href({grade:g})}>고{g}</a>)}
        <a href="/teacher?board=resources" aria-current={!grade?'page':undefined}>자료 전체 보기</a>
      </nav>}

      {questions&&data?.askStatus!=='ready'&&<p className="boardStatus">{data?'온라인 질문 접수 준비 중':'불러오는 중…'}</p>}
      <div className="filters">{['',...categories].map(t=><a key={t} aria-current={category===t?'page':undefined} href={href({category:t})}>{t||'전체'}</a>)}</div>
      <form action="/teacher" method="get" role="search">
        <input type="hidden" name="board" value={kind}/>
        {resources&&grade&&<input type="hidden" name="grade" value={grade}/>}
        {category&&<input type="hidden" name="category" value={category}/>}
        <input key={query} type="search" name="q" aria-label={questions?'질문 검색':resources?'자료 검색':'공지 검색'} placeholder={questions?'질문 검색':resources?'자료 검색':'공지 검색'} defaultValue={query}/>
        <button aria-label="검색"><Search size={20}/></button>
      </form>
      <div className="boardList">
        {visible.map(r=><a key={r.id} href={href({id:r.id})}><small>{r.category}　{r.date}</small><strong>{r.title}</strong><ArrowRight size={18}/></a>)}
        {!visible.length&&<p role="status">{!data?'불러오는 중…':data.error?'게시글을 불러오지 못했습니다. 새로고침해 주세요.':query||category||grade?'검색 결과가 없습니다.':resources?'공개된 자료가 없습니다.':'등록된 글이 없습니다.'}</p>}
      </div>
      {questions&&<a className="return" href="/consult">수강 문의 <ArrowRight size={17}/></a>}
    </>}
  </main>
}
