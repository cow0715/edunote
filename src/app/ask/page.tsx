'use client'

import {useEffect,useState} from 'react'

type Mine={id:string;category:string;title:string;body:string;answer:string|null;published:boolean}
const url='/api/homepage/questions'
export default function Ask(){
  const [mine,setMine]=useState<Mine[]>()
  const [login,setLogin]=useState<boolean>()
  const [version,setVersion]=useState(0)
  const [busy,setBusy]=useState(false)
  const [message,setMessage]=useState('')
  useEffect(()=>{
    let active=true
    fetch(url,{cache:'no-store'}).then(r=>r.json()).then(data=>{
      if(!active)return
      if(data.error)setMessage(data.error)
      setMine(data.rows);setLogin(data.login)
    }).catch(()=>{if(active)setMessage('질문을 불러오지 못했습니다.')})
    return ()=>{active=false}
  },[version])
  async function send(form:HTMLFormElement){
    const data=new FormData(form)
    setBusy(true)
    try{
      const r=await fetch(url,{method:'POST',headers:{'x-homepage':'ask'},body:data})
      const result=await r.json()
      if(!r.ok)return setMessage(result.error)
      form.reset();setMessage('등록했습니다. 아래 내 질문에서 답변을 확인하세요.');setVersion(v=>v+1)
    }catch{setMessage('연결을 확인하고 다시 시도해 주세요.')}
    finally{setBusy(false)}
  }
  const input='w-full rounded-xl border p-3 mt-1'
  return <main className="mx-auto max-w-2xl px-5 py-10">
    <a className="text-sm font-bold" href="https://chujihye.pages.dev/#questions">← 추지혜 영어</a>
    <h1 className="my-6 text-3xl font-bold">학습 질문</h1>
    {mine?<><form className="grid gap-4" onSubmit={e=>{e.preventDefault();void send(e.currentTarget)}}>
      <label>분류<select name="category" className={input}>{['학습','교재','수업','기타'].map(k=><option key={k}>{k}</option>)}</select></label>
      <label>제목<input name="title" className={input} required maxLength={120}/></label>
      <label>질문 내용<textarea name="body" className={input} placeholder="이름, 연락처, 학교 등 개인 정보는 적지 마세요." required maxLength={2500} rows={6}/></label>
      <label>사진 첨부 · 최대 3MB<input className={input} type="file" accept="image/jpeg,image/png,image/webp" name="photo"/></label>
      <p className="text-sm">작성자 확인을 위해 변환한 계정 식별값과 질문, 첨부 사진을 저장합니다. 작성한 질문은 기본 비공개이며 담당자가 답변합니다. 사진은 공개되지 않습니다.</p>
      <label><input type="checkbox" name="public"/> 운영자 확인 후 질문과 답변을 홈페이지에 공개해도 됩니다.</label>
      <button className="min-h-12 rounded-xl bg-blue-700 font-bold text-white" disabled={busy}>{busy?'등록 중…':'질문 등록'}</button>
    </form></>:login===false?<p>카카오 로그인 연결을 준비하고 있습니다. 연결 후 수강 등록 없이도 질문할 수 있습니다.</p>:login?<><p>수강 등록 없이 카카오 로그인으로 질문할 수 있습니다. 로그인 후 이 창으로 돌아와 주세요.</p><a className="my-5 inline-block rounded-xl bg-blue-700 px-5 py-3 text-white" href="/api/auth/course/login" target="_blank" rel="noreferrer">카카오 로그인 ↗</a> <button onClick={()=>setVersion(v=>v+1)}>로그인 확인</button></>:!message&&'로그인 확인 중…'}
    <p className="my-4" role="status">{message}</p>
    {mine&&<><h2 className="my-5 text-xl font-bold">내 질문</h2>{!mine.length&&'등록한 질문이 없습니다.'}{mine.map(q=><details key={q.id} className="border-t py-4 break-words">
      <summary className="cursor-pointer">{q.answer?'답변 완료':'답변 대기'} · {q.published?'공개':'비공개'} · {q.title}</summary>
      <p className="my-4 whitespace-pre-wrap">{q.body}</p><p className="whitespace-pre-wrap font-semibold">{q.answer}</p></details>)}</>}
  </main>
}
