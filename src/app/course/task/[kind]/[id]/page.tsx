import {allowed,dueLabel,finalized} from '@/lib/week-policy'
import { paper,myAttempt } from '@/app/course/online/service'
import { OnlineTest,Waiting } from '@/app/course/online/student'
import { displayed } from '@/app/course/online/model'
import { classifyCourseItems } from '@/lib/course-taxonomy'
import { loadClassTags } from '@/lib/course-taxonomy-server'
import { PackagePractice } from '@/components/course/package-practice'
import { gradeCourseAttempt, type CourseItem } from '@/lib/course-exam'
import { PackageReview } from '@/components/course/package-review'
import { pendingMock } from '@/lib/mock-retries'
import { notFound, redirect } from 'next/navigation'
import { TaskScreen, MockRetryFields } from '@/components/course/task-screen'
import { activeClasses, canStartExam, enrollmentStarts, studentAccount } from '@/lib/course-access'
import { createServiceClient } from '@/lib/supabase/service'
import type { QuizRound, SelfMark } from '@/lib/course-vocab-quiz'
import { VocabPaper } from '@/components/course/vocab-paper'
import { HomeworkChecklist } from '@/components/course/homework-checklist'
import { StudentOmr } from '@/components/course/student-omr'
import { StudentVocabQuiz } from '@/components/course/vocab-quiz'

export const maxDuration=300
export default async function StudentTaskPage({params}:{params:Promise<{kind:string;id:string}>}) {
  const {kind,id}=await params
  if (!['omr','vocab','homework'].includes(kind) || !/^[0-9a-f-]{36}$/i.test(id)) notFound()
  const studentId=await studentAccount()
  if (!studentId) redirect(kind==='vocab'?'/course?notice=vocab~'+id:'/course')
  const classes=await activeClasses(studentId)
  if (!classes.length) notFound()
  const db=createServiceClient()
  const today=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Seoul'}).format(new Date())
  if(kind==='homework'){
    const {data:week,error}=await db.from('week')
      .select('id,class_id,week_number,start_date,course_policy,course_tasks,class!inner(learning_mode),course_homework_sheet(id,revision,submitted,completed,remaining)')
      .eq('id',id).in('class_id',classes).lte('start_date',today)
      .eq('course_homework_sheet.student_id',studentId).maybeSingle()
    if(error) throw error
    const since=week?(await enrollmentStarts(studentId)).get(week.class_id):undefined
    if(!week||(week.class as unknown as {learning_mode:string}|undefined)?.learning_mode!=='csat'||!week.course_tasks?.length||!since||week.start_date<since) notFound()
    const tasks: string[]=week.course_tasks
    const sheet=week.course_homework_sheet[0]
    return <TaskScreen title="이번 주 과제" week={week.week_number} kind="과제 체크">
      <p className="text-sm text-muted-foreground">{dueLabel(week.course_policy,!!sheet)}</p>
      {finalized(week.course_policy)?<p>제출이 종료됐어요. 완료 {sheet?.completed?.length??0} / {tasks.length}개</p>:sheet && (!sheet.submitted||!sheet.remaining.length) ? <>
        <p role="status">{sheet.submitted?'모든 과제를 완료했어요.':'선생님이 과제 기록을 확인하고 있어요.'}</p>
        <ul className="my-3 divide-y rounded-xl border px-4">
          {[...sheet.completed,...sheet.remaining].map(item=><li key={item} className="flex min-h-11 items-center justify-between gap-3 py-2">
            <span>{item}</span><span className="shrink-0 text-sm text-muted-foreground">{sheet.completed.includes(item)?'완료':'미완료'}</span>
          </li>)}
        </ul>
      </> : <HomeworkChecklist key={week.id+':'+(sheet?.revision??-1)} tasks={tasks} completed={sheet?.completed??[]}
        fields={{classId:week.class_id,weekId:week.id,...(sheet?{revision:String(sheet.revision)}:{})}}/>}
    </TaskScreen>
  }
  // Filter joined rows on the server. No other student's answers leave the database.
  if (kind==='omr') {
    const {data:exam,error}=await db.from('course_exam')
      .select('title,items,week!inner(id,class_id,week_number,start_date,course_policy),course_exam_recipient!inner(student_id),course_attempt(*)')
      .eq('id',id).in('week.class_id',classes).lte('week.start_date',today)
      .eq('course_exam_recipient.student_id',studentId).eq('course_attempt.student_id',studentId).maybeSingle()
    if (error) throw error
    if (!exam) notFound()
    const week=exam.week as unknown as {id:string;class_id:string;week_number:number;start_date:string;course_policy:import('@/lib/week-policy').WeekPolicy|null}
    const attempt=exam.course_attempt[0]
    if(!attempt&&!allowed(week.course_policy,'mock'))return <TaskScreen title={exam.title} week={week.week_number} kind="답안 입력 불가"><p>모의고사 답안 입력 기간이 아닙니다.</p></TaskScreen>
    if(!attempt && !await canStartExam(studentId,week.class_id,week.start_date,week.id,'mock')) notFound()
    if(!attempt) return <TaskScreen title={exam.title} week={week.week_number} kind="모의고사 답안지" omrSize={exam.items.length}>
      <p className="text-sm text-muted-foreground">{dueLabel(week.course_policy,false)}</p>
      <StudentOmr classId={week.class_id} weekId={week.id} id={studentId} exam={id} size={exam.items.length}/>
    </TaskScreen>
    const rounds=attempt.retry_rounds
    if(finalized(week.course_policy))return <TaskScreen title={exam.title} week={week.week_number} kind="최종 종료"><p>답안과 복습 기록은 학습 기록에서 확인해 주세요.</p></TaskScreen>
    const left=pendingMock(exam.items,attempt.answers,rounds??[])
    if(!rounds||!left.length) return <TaskScreen title={exam.title} week={week.week_number} kind="답안 제출 완료">
      <p role="status">{left.length?'최초 답안을 저장했어요.':rounds?.length?'오답 복습 완료':'모든 문제를 맞혔어요.'}</p>
    </TaskScreen>
    const [source,tags] = await Promise.all([
      db.from('course_exam').select('package_review').eq('id',id).single(),
      loadClassTags(week.class_id),
    ])
    if(source.error) throw source.error
    const paper=source.data.package_review
    const items=classifyCourseItems(exam.items as CourseItem[],tags)
    if (paper && left.every(n=>paper.items?.[n-1]?.seat===n)) {
      const wrong=gradeCourseAttempt(items,attempt.answers).wrong.filter(q=>left.includes(q.number))
      return <PackagePractice examId={id} items={paper.items} tokens={paper.tokens} assets={paper.assets}
        textStyles={paper.text_styles} wrong={wrong} fallback="/course"/>
    }
    return <TaskScreen title={exam.title} week={week.week_number} kind="모의고사 오답 복습">
      <p className="text-sm text-muted-foreground">{dueLabel(week.course_policy,true)}</p>
      <MockRetryFields classId={week.class_id} weekId={week.id} exam={id} revision={rounds.length}
        left={left} items={items} paperFor={n=>paper?.items?.[n-1]?.seat===n?<PackageReview question={paper.items[n-1]} part="paper" tokens={paper.tokens} assets={paper.assets} textStyles={paper.text_styles}/>:null}/>
    </TaskScreen>
  }
  const {data:test,error}=await db.from('vocab_test')
    .select('title,week!inner(id,class_id,week_number,start_date,course_policy),vocab_test_item(id,test_number),course_vocab_check(revision,online_rounds,marked_items)')
    .eq('id',id).eq('is_active',true).in('week.class_id',classes).lte('week.start_date',today)
    .eq('course_vocab_check.student_id',studentId).maybeSingle()
  if (error) throw error
  if (!test || !test.vocab_test_item.length) notFound()
  const week=test.week as unknown as {id:string;class_id:string;week_number:number;start_date:string;course_policy:import('@/lib/week-policy').WeekPolicy|null}
  const check=test.course_vocab_check[0]
  const online=await paper(id,true)
  if(online&&!online.published_at&&!check)return <TaskScreen title={test.title} week={week.week_number} kind="단어시험"><p>선생님이 시험을 준비하고 있어요.</p></TaskScreen>
  const response=online?.published_at?await myAttempt(id,studentId):null
  if(response&&response.status!=='draft'&&response.status!=='graded')return <Waiting id={id} failed={response.status==='failed'}/>
  if(!check&&!allowed(week.course_policy,'vocab'))return <TaskScreen title={test.title} week={week.week_number} kind="답안 입력 불가"><p>단어시험 응시 기간이 아닙니다.</p></TaskScreen>
  if(!check && !await canStartExam(studentId,week.class_id,week.start_date,week.id,'vocab')) notFound()
  if(online?.published_at&&!check){
    if(response?.status==='graded')return <Waiting id={id} failed={false}/>
    return <OnlineTest due={dueLabel(week.course_policy,false)} key={id} id={id} title={test.title}
      items={online.items.map(({prompt,source,options})=>({prompt,source,options}))}
      initial={response?{revision:response.revision,answers:response.answers}:null}/>
  }
  const fields={classId:week.class_id,weekId:week.id,testId:id,revision:String(check?.revision ?? '')}
  const rounds=(check?.online_rounds ?? []) as QuizRound[]
  const items=[...test.vocab_test_item].sort((a,b)=>a.test_number-b.test_number)
  const marks=(check?.marked_items ?? []) as SelfMark[]
  const selfCheck=<VocabPaper fields={fields} items={items} initial={marks.filter(m=>m.missed).map(m=>m.id)}/>
  return <TaskScreen title={test.title} week={week.week_number} kind={!check?'단어 자가채점':rounds.length>1?'단어 재시험':'단어시험'}>
    {finalized(week.course_policy)?<p>최종 종료 · 자가채점 {marks.filter(m=>!m.missed).length} / {marks.length}개</p>:<>
    <p className="text-sm text-muted-foreground">{dueLabel(week.course_policy,rounds.length>1||!!rounds[0]?.every(x=>x.verdict))}</p>
    {check ? <><StudentVocabQuiz dedicated rounds={rounds} fields={fields}/>
      {!rounds.length && <details className="mt-4"><summary className="min-h-11">자가채점 수정</summary>{selfCheck}</details>}</> : selfCheck}</>}
    {online?.published_at&&response?.status==='graded'&&response.verdicts&&
      <details className="my-4 rounded-panel bg-card px-4">
        <summary className="cursor-pointer py-4 font-semibold">첫 시험 결과 · {response.verdicts.filter(Boolean).length} / {online.items.length}개</summary>
        <ol className="divide-y">{online.items.map((q,i)=><li key={q.id} className="grid gap-1 break-words py-4 text-sm">
          <p className="font-semibold">{i+1}. {q.prompt}</p>
          <p className={response.verdicts?.[i]?'text-primary':'text-destructive'}>{response.verdicts?.[i]?'정답':'오답'} · 내 답 {displayed(q,response.answers[i])||'미응답'}</p>
          {!response.verdicts?.[i]&&<p>정답 · {q.answer}</p>}
          {q.why&&<p className="text-muted-foreground">{q.why}</p>}
        </li>)}</ol>
      </details>}
  </TaskScreen>
}
