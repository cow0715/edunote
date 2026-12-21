'use client'

import { sampleLessons, sampleAnswers } from './feedback-examples'
import { useState } from 'react'
import { ArrowLeft, ArrowRight, Download, PenLine, Search } from 'lucide-react'
import type { Item } from '@/components/homepage/studio/catalog'
import type { demoAnswers } from '@/components/homepage/studio/demo-types'
import { downloadDemo } from './demo-store'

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

type Props = {
  liveLinks?: boolean
  kind:BoardKind
  params:URLSearchParams
  notices:Item[]
  answers:ReturnType<typeof demoAnswers>
  images:Record<string,string>
}

function QuestionDraft({back,initial}:{back:string;initial:string}){
  const [category,setCategory]=useState(tabs.questions.includes(initial)?initial:'수업')
  const [text,setText]=useState('')
  return <>
    <div className="filters">{tabs.questions.map(t=><button key={t} aria-pressed={category===t} onClick={()=>setCategory(t)}>{t}</button>)}</div>
    <label className="questionLabel" htmlFor="question-body">질문 내용</label>
    <p>교재 쪽수와 문항 번호를 함께 적어 주세요.</p>
    <textarea id="question-body" maxLength={1000} value={text} onChange={e=>setText(e.target.value)} />
    <div className="count">{text.length} / 1,000</div>
    <p>시안에서는 질문이 저장되거나 전송되지 않습니다.</p>
    <div className="boardActions"><a href={back}>목록</a><button disabled>등록</button></div>
  </>
}

function downloadLesson(title:string,body:string){
  const url=URL.createObjectURL(new Blob(['\uFEFF추지혜 영어 · 시안용 예시\n\n'+title+'\n\n'+body],{type:'text/plain;charset=utf-8'}))
  const link=document.createElement('a')
  link.href=url
  link.download=title.replaceAll('/','-')+'.txt'
  link.click()
  setTimeout(()=>URL.revokeObjectURL(url),30000)
}

export function SeasonBoard({liveLinks=false,kind,params,notices,answers,images}:Props){
  const grade=['1','2','3'].includes(params.get('grade')||'')?params.get('grade'):null
  const category=params.get('category')||''
  const query=params.get('q')||''
  const id=params.get('id')
  const writing=kind==='questions'&&params.get('write')==='1'
  const [error,setError]=useState(false)
  const resources=kind==='resources'
  const questions=kind==='questions'
  function href(change:Record<string,string|null>){
    const next=new URLSearchParams({board:kind})
    const fields:Record<string,string|null>={grade:resources?grade:null,category,q:query,...change}
    for(const [key,value] of Object.entries(fields)) if(value)next.set(key,value)
    return '/teacher?'+next.toString()
  }
  const rows=kind==='notices'?notices.map(n=>({
    id:n.id,title:n.title,body:n.text,category:n.fields?.category||'공지',date:n.fields?.date,answer:'',
    image:images[n.image],alt:n.alt,file:n.fields?.file,filename:n.fields?.filename,
  })):questions?[...answers,...sampleAnswers].map(a=>({...a,date:a.id.startsWith('example-')?'예시':'',image:'',alt:'',file:'',filename:''})):sampleLessons.filter(r=>!grade||r.grade===grade)
  const selected=rows.find(r=>r.id===id)
  const visible=rows.filter(r=>(!category||category===r.category)&&
    [r.title,r.body,r.answer].join(' ').toLowerCase().includes(query.trim().toLowerCase()))
  const back=href({})
  return <main className="seasonBoard wrap">
    <a className="return" href={id||writing?back:'/teacher'}><ArrowLeft size={18}/>{id||writing?titles[kind]:'홈'}</a>
    {writing?<><h1>질문하기</h1><QuestionDraft back={back} initial={category}/></>:id?<article>
      {selected?<>
        <small>{selected.category}　{selected.date}</small><h1>{selected.title}</h1>
        <p>{selected.body}</p>
        {/* eslint-disable-next-line @next/next/no-img-element -- Local manager images are data URLs. */}
        {selected.image&&<img src={selected.image} alt={selected.alt||selected.title}/>}
        {selected.answer&&<><h3>답변</h3><p>{selected.answer}</p></>}
        {resources&&<button className="return" onClick={()=>downloadLesson(selected.title,selected.body)}><Download size={18}/>자료 다운로드</button>}
        {selected.file&&<button className="return" onClick={async()=>{
          try{await downloadDemo(selected.file!,selected.filename||selected.file!);setError(false)}
          catch{setError(true)}
        }}><Download size={18}/>첨부파일 다운로드</button>}
        {error&&<p role="alert">파일을 열지 못했습니다.</p>}
      </>:<h1>글을 찾을 수 없습니다.</h1>}
      <div className="boardActions"><a href={back}>목록</a>{id==='season-open'&&<a href="/teacher#schedule">시간표 보기 <ArrowRight size={17}/></a>}</div>
    </article>:<>
      <div className="boardTitle"><h1>{titles[kind]}</h1>
        {questions&&<><a href={liveLinks?'/ask/write':href({write:'1'})}><PenLine size={16}/>질문하기</a>{liveLinks&&<a href="/ask/mine">내 질문</a>}</>}
      </div>
      {resources&&<><nav aria-label="학년" className="grades">
        {['3','2','1'].map(g=><a key={g} aria-current={grade===g?'page':undefined} href={href({grade:g})}>고{g}</a>)}
        <a href="/teacher?board=resources" aria-current={!grade?'page':undefined}>자료 전체 보기</a>
      </nav><p>수업 자료는 게시 후 한 달간 열람할 수 있습니다.</p></>}

      {questions&&<p>수업 내용 질문은 교재 쪽수와 문항 번호를 함께 적어 주세요.</p>}
      <div className="filters">{['',...tabs[kind]].map(t=><a key={t} aria-current={category===t?'page':undefined} href={href({category:t})}>{t||'전체'}</a>)}</div>
      <form action="/teacher" method="get" role="search">
        <input type="hidden" name="board" value={kind}/>
        {resources&&grade&&<input type="hidden" name="grade" value={grade}/>}
        {category&&<input type="hidden" name="category" value={category}/>}
        <input type="search" name="q" aria-label={questions?'질문 검색':resources?'자료 검색':'공지 검색'} placeholder={questions?'질문 검색':resources?'자료 검색':'공지 검색'} defaultValue={query}/>
        <button aria-label="검색"><Search size={20}/></button>
      </form>
      <div className="boardList">
        {visible.map(r=><a key={r.id} href={href({id:r.id})}><small>{r.category}　{r.date}</small><strong>{r.title}</strong><ArrowRight size={18}/></a>)}
        {!resources&&!visible.length&&<p>{query||category?'검색 결과가 없습니다.':'등록된 글이 없습니다.'}</p>}
      </div>
      {resources&&!visible.length&&<div className="gate"><b>{grade?'고'+grade+' ':''}{category||'수업'} 자료</b><p>검색 결과가 없습니다.</p></div>}
      {questions&&<a className="return" href="/teacher#contact">수강 문의 <ArrowRight size={17}/></a>}
    </>}
  </main>
}
