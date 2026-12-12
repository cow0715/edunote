export type LearningLog = {
  days: { date:string; duration:string; graded:string; review:string }[]
  correct:string; longest:string; reason:string; teacher:string
  questions:{number:string; text:string; answer:string}[]
}

export function LearningLogFields(){
  return <fieldset className="grid gap-3"><legend className="font-bold">냉중지추 학습 기록</legend>
    {Array.from({length:5},(_,i)=><fieldset key={i} className="grid gap-2 rounded-xl border p-3 sm:grid-cols-2">
      <legend>Day {i+1} · {i*5+1}~{i*5+5}번</legend>
      <label>푼 날 <input name={'date'+i} type="date"/></label>
      <label>걸린 시간 <input name={'duration'+i} maxLength={40} placeholder="예: 18분"/></label>
      <label>채점했나요? <select name={'graded'+i}><option value="">미기입</option><option>완료</option><option>미완료</option></select></label>
      <label>다시 볼 문항 <input name={'review'+i} maxLength={80}/></label>
      <label>숙제 확인 <select name={'dayStatus'+i}><option value="">미확인</option><option>완료</option><option>미완료</option></select></label>
    </fieldset>)}
    <label>맞힌 문항 <input type="number" min="0" max="25" name="correct"/> / 25</label>
    {[0,1,2].map(i=><fieldset key={i} className="grid gap-2"><legend>질문 {i+1}</legend>
      <label>문항 <input name={'number'+i} type="number" min="1" max="25"/></label>
      <label>질문 <textarea name={'text'+i} maxLength={900}/></label>
      <label>답변 <textarea name={'answer'+i} maxLength={1000}/></label>
    </fieldset>)}
    <label>가장 오래 걸린 문항 <input name="longest" type="number" min="1" max="25"/></label>
    <label>이유 <input name="reason" maxLength={500}/></label>
    <label>선생님 확인 <input name="teacher" maxLength={300}/></label>
  </fieldset>
}

export function SavedLearningLog({log}:{log:LearningLog}){
  return <details><summary>접수한 학습 기록 보기</summary>
    {log.days.map((d,i)=><p key={i}>Day {i+1} · {d.date||'날짜 미기입'} · {d.duration||'시간 미기입'} · 채점 {d.graded||'미기입'} · 다시 볼 문항 {d.review||'—'}</p>)}
    <p>맞힌 문항 {log.correct||'—'} / 25</p>
    {log.questions.map((q,i)=><p key={i}>{q.number}번 · {q.text} · 답변 {q.answer||'대기'}</p>)}
    <p>가장 오래 걸린 문항 {log.longest||'—'} · {log.reason}</p><p>선생님 확인 · {log.teacher||'—'}</p>
  </details>
}
