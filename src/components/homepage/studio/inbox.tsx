import { useEffect, useState } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'

type Question = {id:string; category:string; title:string; body:string; photo:string|null; requested_public:boolean; published:boolean; answer:string|null; created_at:string}
const columns='id,category,title,body,photo,requested_public,published,answer,created_at'
export function Inbox({db}:{db:SupabaseClient}){
  const [rows,setRows]=useState<Question[]>([])
  const [query,setQuery]=useState('')
  const [filter,setFilter]=useState('전체')
  const [message,setMessage]=useState('질문 확인 중…')
  const [busy,setBusy]=useState(false)
  const [page,setPage]=useState(0)
  const [refresh,setRefresh]=useState(0)
  useEffect(()=>{
    let active=true
    async function load(){
      let req=db.from('homepage_question').select(columns).order('created_at',{ascending:false})
      if(filter==='미답변')req=req.is('answer',null)
      if(filter==='답변 완료')req=req.not('answer','is',null)
      if(query.trim())req=req.ilike('title','%'+query.trim()+'%')
      const {data,error}=await req.range(page*20,page*20+20)
      if(!active)return
      setRows(data || [])
      setMessage(error?'질문을 불러오지 못했습니다.':data?.length?'':'해당 질문이 없습니다.')
    }
    void load()
    return ()=>{active=false}
  },[db,page,filter,query,refresh])
  async function answer(q:Question,form:FormData|null){
    if(!form&&!confirm('질문과 답변을 삭제할까요?'))return
    const body=String(form?.get('answer')||'').trim()
    const show=!!form?.has('public') && q.requested_public
    if(show&&!confirm('질문과 답변을 누구나 볼 수 있습니다. 개인 정보가 없는지 확인했나요?'))return
    setBusy(true)
    const base=db.from('homepage_question')
    let req=(form?base.update({answer:body||null,published:show&&!!body,answered_at:body?new Date().toISOString():null}):base.delete()).eq('id',q.id)
    req=q.answer===null?req.is('answer',null):req.eq('answer',q.answer)
    const {error,data}=await req.eq('published',q.published).select('id')
    setBusy(false)
    if(error || !data?.length){setMessage('변경하지 못했습니다. 다른 답변이 있는지 새로고침해 주세요.');return}
    setRefresh(n=>n+1)
  }
  async function photo(name:string){
    const {data,error}=await db.storage.from('homepage-inquiries').createSignedUrl(name,60)
    if(error||!data)return setMessage('사진을 열 수 없습니다.')
    window.open(data.signedUrl,'_blank','noopener,noreferrer')
  }
  return <>
    <div className="hm-head"><h2>질문과 답변</h2><div className="hm-tools">
      <select aria-label="답변 상태" value={filter} onChange={e=>{setFilter(e.target.value);setPage(0)}}>{['전체','미답변','답변 완료'].map(f=><option key={f}>{f}</option>)}</select>
      <input type="search" placeholder="제목 검색" aria-label="질문 검색" value={query} onChange={e=>{setQuery(e.target.value);setPage(0)}}/>
    </div></div>
    <p>답변은 등록 즉시 작성자에게 표시됩니다. 공개 동의가 있는 글만 검토 후 공개할 수 있습니다.</p>
    <p role="status">{message}</p>
    <div inert={busy}>{rows.slice(0,20).map(q=><details key={q.id} className="hm-reply">
      <summary>{q.answer?'답변 완료':'미답변'} · {q.category}　{q.title}　<small>{q.created_at.slice(0,10)}</small></summary>
      <p>{q.body}</p>
      {q.photo&&<button onClick={()=>photo(q.photo!)}>첨부 사진 보기 ↗</button>}
      <form key={q.answer+String(q.published)} onSubmit={e=>{e.preventDefault();void answer(q,new FormData(e.currentTarget))}}>
        <textarea rows={5} name="answer" aria-label="답변" required maxLength={4000} defaultValue={q.answer||''}/>
        {q.requested_public?<label><input name="public" type="checkbox" defaultChecked={q.published}/> 질문과 답변 공개 승인</label>:<small>비공개 질문</small>}
        <div className="hm-tools"><button type="button" className="danger" onClick={()=>answer(q,null)}>질문 삭제</button>
          {q.answer&&<button type="button" onClick={()=>{if(confirm('답변을 회수할까요?'))void answer(q,new FormData())}}>답변 회수</button>}
          <button className="primary">답변 {q.answer?'수정':'등록'}</button></div>
      </form>
    </details>)}</div>
    <div className="hm-tools"><button disabled={!page} onClick={()=>setPage(page-1)}>이전</button>{page+1}<button disabled={rows.length<=20} onClick={()=>setPage(page+1)}>다음</button></div>
  </>
}
