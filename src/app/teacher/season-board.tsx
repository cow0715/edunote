'use client'
import { Input as FieldInput } from '@/components/ui/input'
import { ViewStatus } from '@/components/ui/view-status'

import { ArrowLeft, ArrowRight, PenLine, Search } from 'lucide-react'
import type { Item } from '@/components/homepage/studio/catalog'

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
  kind:BoardKind
  params:URLSearchParams
  notices:Item[]
}

export function SeasonBoard({kind,params,notices}:Props){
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
  const rows=kind==='notices'?notices.map(n=>({
    id:n.id,title:n.title,body:n.text,category:n.fields?.category||'공지',date:n.fields?.date,
  })):[]
  const selected=rows.find(r=>r.id===id)
  const visible=rows.filter(r=>(!category||category===r.category)&&
    [r.title,r.body].join(' ').toLowerCase().includes(query.trim().toLowerCase()))
  const back=href({})
  return <main className="seasonBoard wrap">
    <a className="return" href={id?back:'/teacher'}><ArrowLeft size={18}/>{id?titles[kind]:'홈'}</a>
    {id?<article>
      {selected?<>
        <small>{selected.category}　{selected.date}</small><h1>{selected.title}</h1>
        <p>{selected.body}</p>
      </>:<h1>글을 찾을 수 없습니다.</h1>}
      <div className="boardActions"><a href={back}>목록</a>{id==='season-open'&&<a href="/teacher#schedule">시간표 보기 <ArrowRight size={17}/></a>}</div>
    </article>:<>
      <div className="boardTitle"><h1>{titles[kind]}</h1>
        {questions&&<><a href="/ask/write"><PenLine size={16}/>질문하기</a><a href="/ask/mine">내 질문</a></>}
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
        <FieldInput type="search" name="q" aria-label={questions?'질문 검색':resources?'자료 검색':'공지 검색'} placeholder={questions?'질문 검색':resources?'자료 검색':'공지 검색'} defaultValue={query}/>
        <button aria-label="검색"><Search size={20}/></button>
      </form>
      <div className="boardList">
        {visible.map(r=><a key={r.id} href={href({id:r.id})}><small>{r.category}　{r.date}</small><strong>{r.title}</strong><ArrowRight size={18}/></a>)}
        {!resources&&!visible.length&&<p>{query||category?'검색 결과가 없습니다.':'등록된 글이 없습니다.'}</p>}
      </div>
      {resources&&!visible.length&&<div className="gate"><b>{grade?'고'+grade+' ':''}{category||'수업'} 자료</b><ViewStatus>검색 결과가 없습니다.</ViewStatus></div>}
      {questions&&<a className="return" href="/teacher#contact">수강 문의 <ArrowRight size={17}/></a>}
    </>}
  </main>
}
