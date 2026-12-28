import { ViewStatus } from '@/components/ui/view-status'
import {rosterAtDate} from '@/lib/week-roster'
import { createServiceClient } from '@/lib/supabase/service'
import { roundStatus, type QuizRound, type SelfMark } from '@/lib/course-vocab-quiz'
import { StaffVocabReview } from './vocab-quiz'
import {RetryPanel} from './retry-panel'
import { RefreshStatus } from './refresh-status'
import { retryDeliveryLabels } from '@/lib/course-retry-delivery'

export const labels = {
  review:'조교 확인 중', retry:'재시험 대상', retryOpen:'재시험 응시 중',
  open:'온라인시험 응시 중', ready:'온라인시험 대기', absent:'자가채점 미입력', passed:'통과',
} as const

export function stage(saved:boolean, rounds:QuizRound[], marks:SelfMark[]):keyof typeof labels {
  if (!saved) return 'absent'
  if (!rounds.length) return marks.some(m=>m.missed)?'retry':'passed'
  const index = rounds.length-1
  const status = roundStatus(rounds[index],index)
  return status==='open' && index>0 ? 'retryOpen' : status
}

/** The calling staff page has verified class and week access. */
export async function WeekVocabStatus({classId,weekId,assistant=false,archived=false,rosterIds,date}:{
  classId:string;weekId:string;assistant?:boolean;archived?:boolean;rosterIds?:string[];date?:string|null
}) {
  const db = createServiceClient()
  const tests = await db.from('vocab_test').select('id,title,is_active').eq('week_id',weekId).order('created_at',{ascending:false})
  if (tests.error) throw tests.error
  if (!tests.data.length) return <section className="mb-5 rounded-2xl border p-5"><h2 className="font-bold">주차 단어시험 현황</h2><ViewStatus className="mt-2 text-sm text-muted-foreground">등록된 단어시험이 없습니다.</ViewStatus></section>
  const [members,checks,notices] = await Promise.all([
    db.from('class_student').select('student_id,joined_at,student!inner(name)').eq('class_id',classId).is('left_at',null).lte('joined_at',new Date().toISOString()),
    db.from('course_vocab_check').select('student_id,test_id,revision,marked_items,online_rounds,student!inner(name)').in('test_id',tests.data.map(test=>test.id)),
    db.from('course_vocab_retry_notice').select('*').in('test_id',tests.data.map(test=>test.id)),
  ])
  if (members.error || checks.error || notices.error) throw members.error || checks.error || notices.error
  const rosterIdsSet=rosterIds?new Set(rosterIds):null
  const current = new Map(rosterAtDate(members.data,date??null,checks.data.map(c=>c.student_id)).filter(m=>!rosterIdsSet||rosterIdsSet.has(m.student_id)).map(m=>[String(m.student_id),(m.student as unknown as {name:string}).name]))
  return <section className="grid gap-5 rounded-[20px] bg-card p-4 sm:p-6">
    <header className="flex items-center justify-between gap-3"><h2 className="text-[15px] font-bold">이번 주 단어 시험</h2><RefreshStatus/></header>
    {!tests.data.some(t=>t.is_active||checks.data.some(c=>c.test_id===t.id))&&<p>진행 중인 시험이나 저장된 결과가 없습니다.</p>}
    {tests.data.map(test=>{
      const saved = new Map(checks.data.filter(c=>c.test_id===test.id).map(c=>[String(c.student_id),c]))
      if (!test.is_active && !saved.size) return null
      const roster = new Map(test.is_active ? current : [])
      for (const [id,c] of saved) roster.set(id,(c.student as unknown as {name:string}).name)
      const rows = [...roster].map(([id,name])=>{
        const check = saved.get(id)
        const rounds = (check?.online_rounds ?? []) as QuizRound[]
        return {id,name,check,rounds,state:stage(!!check,rounds,(check?.marked_items??[]) as SelfMark[])}
      }).sort((a,b)=>Number(b.state==='review')-Number(a.state==='review') || a.name.localeCompare(b.name,'ko'))
      return <article key={test.id} className="grid min-w-0 gap-2 border-t pt-3">
        <h3 className="font-bold">{test.title} <span className="text-xs font-normal text-muted-foreground">{test.is_active?'':'종료 · '}학생 {rows.length}명</span></h3>
        {!assistant&&!archived&&test.is_active&&<RetryPanel classId={classId} weekId={weekId} kind="vocab" title={test.title} rows={rows.flatMap(({id,name,state,rounds,check})=>{
          if(state!=='retry'||!current.has(id))return []
          const wrong=rounds.at(-1)?.filter(i=>i.verdict==='wrong').length??(check?.marked_items as SelfMark[]).filter(m=>m.missed).length
          return wrong?[{id,name,wrong}]:[]
        })}/>}
        <dl className="flex flex-wrap gap-x-4 gap-y-1">{([rows.some(r=>r.state==='review')?'review':'retryOpen','retry','passed'] as const).map(key=><div key={key} className="flex items-baseline gap-1">
          <dt className="text-xs">{labels[key]}</dt><dd className="text-sm font-bold tabular-nums">{rows.filter(r=>r.state===key).length}명</dd>
        </div>)}</dl>
        <ul className="divide-y">{rows.map(({id,name,state,rounds,check})=>{
          const notice = notices.data.find(n=>n.student_id===id && n.test_id===test.id)
          const marks = check?.marked_items as SelfMark[] | undefined
          const round = rounds.at(-1)
          return <li key={id} className="py-4">
            <div className="flex items-center justify-between gap-2"><b>{name}</b><strong className="rounded-full bg-secondary px-2.5 py-1 text-xs">{labels[state]}</strong></div>
            {marks && <p className="mt-1 text-xs text-muted-foreground">자가채점 {marks.filter(m=>!m.missed).length}/{marks.length}
              {round && ' · '+(rounds.length===1?(round[0]?.paper?'첫 시험':'온라인시험'):'재시험 '+(rounds.length-1)+'회')}
              {state==='review' && ' · 판정 대기 '+round?.filter(item=>item.verdict==='review').length+'개'}</p>}
            {notice && <details className="mt-2 rounded-xl bg-muted px-3 text-sm">
              <summary className="min-h-11 cursor-pointer content-center font-semibold">재시험 알림톡 · {retryDeliveryLabels[notice.delivery_status as keyof typeof retryDeliveryLabels] ?? retryDeliveryLabels.preview}</summary>
              <p>수신 대상 · {name} {notice.phone_last4 && '(끝번호 '+notice.phone_last4+')'}</p>
              <p className="whitespace-pre-line py-3">{notice.message}</p>
            </details>}
            {state==='review' && check && test.is_active && current.has(id) && !archived && <StaffVocabReview key={check.revision} rounds={rounds}
              fields={{classId,weekId,studentId:id,testId:test.id,revision:String(check.revision),role:assistant?'assistant':''}}/>}
          </li>
        })}</ul>
        {!rows.length && <p className="text-sm text-muted-foreground">해당 시험에 표시할 학생이 없습니다.</p>}
      </article>
    })}
  </section>
}
