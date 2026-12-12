import type { ReactNode } from 'react'
import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'
import { ChevronLeft } from 'lucide-react'
import { activeClasses, studentAccount } from '@/lib/course-access'
import { createServiceClient } from '@/lib/supabase/service'
import type { QuizRound, SelfMark } from '@/lib/course-vocab-quiz'
import { ActionForm } from '@/components/course/action-form'
import { StudentOmr } from '@/components/course/student-omr'
import { StudentVocabQuiz } from '@/components/course/vocab-quiz'

function TaskScreen({title,week,kind,children}:{title:string;week:number;kind:string;children:ReactNode}) {
  return <main className="mx-auto min-h-dvh w-full max-w-[430px] bg-background px-4 pb-[max(24px,env(safe-area-inset-bottom))] pt-[max(8px,env(safe-area-inset-top))] text-foreground">
    <Link href="/course" className="mb-4 inline-flex min-h-11 items-center gap-1 text-sm font-semibold"><ChevronLeft size={18}/>홈으로</Link>
    <header className="mb-6"><p className="text-sm font-bold text-muted-foreground">{week}주차 · {title}</p>
      <h1 className="mt-1 text-2xl font-extrabold tracking-tight">{kind}</h1></header>
    {children}
  </main>
}

export default async function StudentTaskPage({params}:{params:Promise<{kind:string;id:string}>}) {
  const {kind,id}=await params
  if (!['omr','vocab'].includes(kind) || !/^[0-9a-f-]{36}$/i.test(id)) notFound()
  const studentId=await studentAccount()
  if (!studentId) redirect('/course')
  const classes=await activeClasses(studentId)
  if (!classes.length) notFound()
  const db=createServiceClient()
  const today=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Seoul'}).format(new Date())
  const weeks=await db.from('week').select('id,class_id,week_number').in('class_id',classes).lte('start_date',today)
  if (weeks.error) throw weeks.error
  if (!weeks.data.length) notFound()
  const weekIds=weeks.data.map(w=>w.id)
  if (kind==='omr') {
    const recipient=await db.from('course_exam_recipient').select('exam_id').eq('student_id',studentId).eq('exam_id',id).maybeSingle()
    if (recipient.error) throw recipient.error
    if (!recipient.data) notFound()
    const exam=await db.from('course_exam').select('week_id,title,items').in('week_id',weekIds).eq('id',id).maybeSingle()
    if (exam.error) throw exam.error
    if (!exam.data) notFound()
    const weekId=exam.data.week_id
    const week=weeks.data.find(w=>w.id===weekId)!
    const attempt=await db.from('course_attempt').select('exam_id').eq('student_id',studentId).eq('exam_id',id).maybeSingle()
    if (attempt.error) throw attempt.error
    return <TaskScreen title={exam.data.title} week={week.week_number} kind={attempt.data?'답안 제출 완료':'모의고사 답안지'}>
      {attempt.data ? <p role="status">답안지를 제출했어요.</p> : <>
        <p className="mb-4 text-sm">문제 번호 옆에서 고른 답을 눌러 주세요.</p>
        <StudentOmr classId={week.class_id} weekId={week.id} id={studentId} exam={id} size={exam.data.items.length}/>
      </>}
    </TaskScreen>
  }
  const test=await db.from('vocab_test').select('week_id,title,vocab_test_item(id,test_number)').eq('id',id).in('week_id',weekIds).eq('is_active',true).maybeSingle()
  if (test.error) throw test.error
  if (!test.data || !test.data.vocab_test_item.length) notFound()
  const weekId=test.data.week_id
  const week=weeks.data.find(w=>w.id===weekId)!
  const check=await db.from('course_vocab_check').select('revision,online_rounds,marked_items').eq('test_id',id).eq('student_id',studentId).maybeSingle()
  if (check.error) throw check.error
  const fields={classId:week.class_id,weekId:week.id,testId:id,revision:String(check.data?.revision ?? '')}
  const rounds=(check.data?.online_rounds ?? []) as QuizRound[]
  const items=[...test.data.vocab_test_item].sort((a,b)=>a.test_number-b.test_number)
  const marks=(check.data?.marked_items ?? []) as SelfMark[]
  const selfCheck=<ActionForm fields={{...fields,op:'vocabCheck',itemIds:items.map(i=>i.id).sort().join(',')}} label="종이시험 결과 저장">
    <fieldset><legend className="mb-3">종이에 한글 뜻을 쓴 뒤, 틀린 번호만 눌러 주세요. 모두 맞았다면 바로 저장하세요.</legend>
      <div className="grid grid-cols-4 gap-2">{items.map(i=><label key={i.id} className="flex min-h-12 items-center justify-center gap-2 rounded-xl bg-secondary">
        <input type="checkbox" name="missed" value={i.id} defaultChecked={marks.some(m=>m.id===i.id && m.missed)}/>{i.test_number}번
      </label>)}</div></fieldset></ActionForm>
  return <TaskScreen title={test.data.title} week={week.week_number} kind={!check.data?'단어 자가채점':rounds.length>1?'단어 재시험':'단어시험'}>
    {check.data ? <><StudentVocabQuiz dedicated rounds={rounds} fields={fields}/>
      {!rounds.length && <details className="mt-4"><summary className="min-h-11">자가채점 수정</summary>{selfCheck}</details>}</> : selfCheck}
  </TaskScreen>
}
