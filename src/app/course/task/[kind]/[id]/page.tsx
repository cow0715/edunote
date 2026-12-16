import { classifyCourseItems } from '@/lib/course-taxonomy'
import { loadClassTags } from '@/lib/course-taxonomy-server'
import type { CourseItem } from '@/lib/course-exam'
import { PackageReview } from '@/components/course/package-review'
import { pendingMock } from '@/lib/mock-retries'
import type { ReactNode } from 'react'
import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'
import { ChevronLeft } from 'lucide-react'
import { activeClasses, studentAccount } from '@/lib/course-access'
import { createServiceClient } from '@/lib/supabase/service'
import type { QuizRound, SelfMark } from '@/lib/course-vocab-quiz'
import { ActionForm } from '@/components/course/action-form'
import { VocabPaper } from '@/components/course/vocab-paper'
import { StudentOmr } from '@/components/course/student-omr'
import { StudentVocabQuiz } from '@/components/course/vocab-quiz'

function TaskScreen({title,week,kind,children,omrSize}:{title:string;week:number;kind:string;children:ReactNode;omrSize?:number}) {
  const tabletWidth=omrSize===45?'md:max-w-[1040px]':omrSize===12?'md:max-w-[800px]':'md:max-w-[720px]'
  return <main className={`mx-auto min-h-dvh w-full max-w-[430px] bg-background px-4 pb-[max(24px,env(safe-area-inset-bottom))] pt-[max(8px,env(safe-area-inset-top))] text-foreground md:px-6 ${tabletWidth}`}>
    <Link prefetch={false} href="/course" className="mb-4 [@media(max-height:680px)]:mb-0 inline-flex min-h-11 items-center gap-1 text-sm font-semibold"><ChevronLeft size={18}/>홈으로</Link>
    <header className="mb-6 [@media(max-height:680px)]:mb-3"><p className="text-sm font-bold text-muted-foreground [overflow-wrap:anywhere]">{title.startsWith(week+'주차')?title:week+'주차 · '+title}</p>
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
  // Filter joined rows on the server. No other student's answers leave the database.
  if (kind==='omr') {
    const {data:exam,error}=await db.from('course_exam')
      .select('title,items,week!inner(id,class_id,week_number),course_exam_recipient!inner(student_id),course_attempt(*)')
      .eq('id',id).in('week.class_id',classes).lte('week.start_date',today)
      .eq('course_exam_recipient.student_id',studentId).eq('course_attempt.student_id',studentId).maybeSingle()
    if (error) throw error
    if (!exam) notFound()
    const week=exam.week as unknown as {id:string;class_id:string;week_number:number}
    const attempt=exam.course_attempt[0]
    if(!attempt) return <TaskScreen title={exam.title} week={week.week_number} kind="모의고사 답안지" omrSize={exam.items.length}>
      <StudentOmr classId={week.class_id} weekId={week.id} id={studentId} exam={id} size={exam.items.length}/>
    </TaskScreen>
    const rounds=attempt.retry_rounds
    const left=pendingMock(exam.items,attempt.answers,rounds??[])
    if(!rounds||!left.length) return <TaskScreen title={exam.title} week={week.week_number} kind="답안 제출 완료">
      <p role="status">{left.length?'최초 답안을 저장했어요.':rounds?.length?rounds.length+'차 재시험 통과':'모든 문제를 맞혔어요.'}</p>
    </TaskScreen>
    const [source,tags] = await Promise.all([
      db.from('course_exam').select('package_review').eq('id',id).single(),
      loadClassTags(week.class_id),
    ])
    if(source.error) throw source.error
    const paper=source.data.package_review
    const items=classifyCourseItems(exam.items as CourseItem[],tags)
    return <TaskScreen title={exam.title} week={week.week_number} kind={(rounds.length+1)+'차 모의고사 재시험'}>
      <p role="status" className="mb-2 text-sm">남은 오답 {left.length}개 · 최초 성적은 그대로 유지돼요.</p>
      <ActionForm key={rounds.length} fields={{op:'mockRetry',classId:week.class_id,weekId:week.id,exam:id,revision:String(rounds.length)}} label="재시험 제출">
        {left.map(n=><fieldset key={n} className="min-w-0 rounded-xl border p-3 md:rounded-[20px] md:p-5">
          <legend className="px-1 text-sm font-bold">{n}번 · {items[n-1].type}</legend>
          {paper?.items?.[n-1]?.seat===n?<PackageReview question={paper.items[n-1]} part="paper" tokens={paper.tokens} assets={paper.assets} textStyles={paper.text_styles}/>:<p className="text-sm">종이 시험지의 {n}번 문제를 보고 답을 선택하세요.</p>}
          <div className="mt-2 grid grid-cols-5 gap-1 md:mt-4 md:gap-3">{[1,2,3,4,5].map(value=><label key={value} className="grid min-h-11 md:min-h-12 cursor-pointer place-items-center rounded-xl bg-secondary text-lg has-[:checked]:bg-primary has-[:checked]:text-primary-foreground focus-within:ring-2">
            <input type="radio" className="sr-only" name={'pick'+n} value={value} required aria-label={n+'번 답 '+value}/>{'①②③④⑤'[value-1]}
          </label>)}</div>
        </fieldset>)}
      </ActionForm>
    </TaskScreen>
  }
  const {data:test,error}=await db.from('vocab_test')
    .select('title,week!inner(id,class_id,week_number),vocab_test_item(id,test_number),course_vocab_check(revision,online_rounds,marked_items)')
    .eq('id',id).eq('is_active',true).in('week.class_id',classes).lte('week.start_date',today)
    .eq('course_vocab_check.student_id',studentId).maybeSingle()
  if (error) throw error
  if (!test || !test.vocab_test_item.length) notFound()
  const week=test.week as unknown as {id:string;class_id:string;week_number:number}
  const check=test.course_vocab_check[0]
  const fields={classId:week.class_id,weekId:week.id,testId:id,revision:String(check?.revision ?? '')}
  const rounds=(check?.online_rounds ?? []) as QuizRound[]
  const items=[...test.vocab_test_item].sort((a,b)=>a.test_number-b.test_number)
  const marks=(check?.marked_items ?? []) as SelfMark[]
  const selfCheck=<VocabPaper fields={fields} items={items} initial={marks.filter(m=>m.missed).map(m=>m.id)}/>
  return <TaskScreen title={test.title} week={week.week_number} kind={!check?'단어 자가채점':rounds.length>1?'단어 재시험':'단어시험'}>
    {check ? <><StudentVocabQuiz dedicated rounds={rounds} fields={fields}/>
      {!rounds.length && <details className="mt-4"><summary className="min-h-11">자가채점 수정</summary>{selfCheck}</details>}</> : selfCheck}
  </TaskScreen>
}
