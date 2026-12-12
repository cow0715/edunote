'use client'
import { useState } from 'react'
import { StudentVocabQuiz, StaffVocabReview } from '@/components/course/vocab-quiz'
import { paperResult, gradeQuizAnswer, retryRound, roundStatus, type QuizRound } from '@/lib/course-vocab-quiz'

const words = [
  {id:'1',word:'purchase',meaning:'구매하다, 구입하다'},
  {id:'2',word:'arrive',meaning:'도착하다'},
  {id:'3',word:'read',meaning:'읽다'},
]
export function QuizDemo() {
  const [rounds,setRounds] = useState<QuizRound[]>([])
  const [staff,setStaff] = useState(false)
  const current = rounds.at(-1)
  async function submit(_: {ok:boolean;message:string}, form:FormData) {
    const op = form.get('op')
    if (op === 'vocabSubmit' && current && roundStatus(current,rounds.length-1)==='open') {
      setRounds([...rounds.slice(0,-1),current.map(w=>gradeQuizAnswer(w,rounds[0],rounds.length-1,form))])
    } else if (op === 'vocabReview' && current && staff) {
      const reviewed:QuizRound = current.map(w=>w.verdict==='review'
        ? {...w,verdict:form.get('decision-'+w.id)==='correct'?'correct':'wrong'} : w)
      setRounds([...rounds.slice(0,-1),reviewed])
    } else if (op === 'vocabRetry' && current) {
      setRounds([...rounds,retryRound(current,rounds.length-1)])
    } else return {ok:false,message:'현재 시험 상태를 확인해 주세요.'}
    return {ok:true,message:'반영했습니다.'}
  }
  return <main className="mx-auto grid max-w-[460px] gap-4 p-4 text-foreground">
    <header><p className="text-sm">수능반 · 시연용 학생</p><h1 className="text-2xl font-bold">주간 단어시험</h1></header>
    <nav className="flex gap-2" aria-label="시연 역할">{['학생','조교'].map((role,i)=>
      <button key={role} aria-pressed={staff===Boolean(i)} className="min-h-11 rounded-xl border px-4 aria-pressed:bg-primary aria-pressed:text-primary-foreground" onClick={()=>setStaff(Boolean(i))}>{role} 화면</button>)}</nav>
    <section className="grid gap-2 rounded-[20px] bg-[var(--share-card)] p-5">
      {staff ? <><h2 className="font-bold">답안 확인</h2>{current?.some(w=>w.verdict==='review')
        ? <StaffVocabReview fields={{}} rounds={rounds} submitAction={submit}/> : <p>확인할 답안이 없습니다.</p>}</>
        : !rounds.length ? <form onSubmit={e=>{
          e.preventDefault()
          const missed=new Set(new FormData(e.currentTarget).getAll('missed'))
          setRounds([paperResult(words,words.map(w=>({id:w.id,missed:missed.has(w.id)})))])
        }}><fieldset><legend>종이시험에서 틀린 번호만 체크하세요.</legend>
          {words.map((w,i)=><label className="flex min-h-11 items-center gap-2" key={w.id}><input name="missed" value={w.id} type="checkbox"/>{i+1}번 · {w.word}</label>)}</fieldset>
          <button className="min-h-11 font-bold">종이시험 결과 저장</button></form>
        : <StudentVocabQuiz fields={{}} rounds={rounds} submitAction={submit}/>}
    </section>
    {rounds[0]?.some(w=>w.verdict) && <section className="grid gap-2 rounded-[20px] bg-[var(--share-card)] p-5">
      <h2 className="font-bold">응시 기록</h2>
      {rounds.map((r,i)=><div key={i}><strong>{i?'재시험 '+i+'회':'첫 시험'}</strong>{r.map(w=><p key={w.id}>{w.word} · {w.verdict ? (w.answer || '미응답')+' · '+({correct:'정답',wrong:'오답',review:'검토 대기'}[w.verdict]) : '응시 중'}</p>)}</div>)}
    </section>}
    {rounds.length>0&&<button className="min-h-11 underline" onClick={()=>{setRounds([]);setStaff(false)}}>처음부터 다시 시연</button>}
  </main>
}
