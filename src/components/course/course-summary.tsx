import { Card } from '@/app/share/[token]/share-components'
import { CourseTypeAnalysis, CourseWrongExam, WrongItem } from './course-type-analysis'
import { startWordTask } from '@/app/course/start-word-task'
import { roundStatus, vocabMistakes, type SelfMark, type SourceItem, type QuizRound } from '@/lib/course-vocab-quiz'
import { cache } from 'react'
import Link from 'next/link'
import { isWeekInPeriod } from '@/lib/class-periods'
import { activeClasses, studentAccount } from '@/lib/course-access'
import { gradeCourseAttempt, type CourseItem } from '@/lib/course-exam'
import { createServiceClient } from '@/lib/supabase/service'
import { ActionForm } from './action-form'
import { ChevronRight } from 'lucide-react'

const states:Record<string,string>={open:'대기',submitted:'확인 대기',confirmed:'확인 완료',revise:'보완 요청'}
const kinds:Record<string,string>={homework:'숙제',makeup:'보강',question:'질문',material:'자료'}
export const loadCourse = cache(async (studentId: string, periodId?: string) => {
  const own=await studentAccount()===studentId
  const classes=await activeClasses(studentId)
  if(!classes.length)return null
  const db=createServiceClient()
  const [weekRows, periods, classRows] = await Promise.all([
    db.from('week').select('id,class_id,week_number,start_date').in('class_id',classes).order('start_date',{ascending:false}),
    db.from('class_period').select('*').in('class_id',classes),
    db.from('class').select('id,class_type').in('id',classes),
  ])
  if (weekRows.error || periods.error || classRows.error) throw weekRows.error || periods.error || classRows.error
  const regular = classRows.data.filter(row => row.class_type === 'regular').map(row => row.id)
  const selectedClasses = regular.length ? regular : classes
  const selectedPeriods = periods.data.filter(period => periodId ? period.id === periodId : period.is_current && selectedClasses.includes(period.class_id))
  const weeks = weekRows.data.filter(week => selectedPeriods.some(period => isWeekInPeriod(week,period)) ||
    (!periodId && selectedClasses.includes(week.class_id) && !periods.data.some(period => period.class_id === week.class_id)))
  const weekIds=(weeks??[]).map(w=>w.id)
  if(!weekIds.length)return null
  const [exams,activities]=await Promise.all([
    db.from('course_exam').select('id,week_id,title,items,results_public,package_name').in('week_id',weekIds).order('created_at',{ascending:false}),
    db.from('course_activity').select('*').in('week_id',weekIds).or('student_id.eq.'+studentId+',student_id.is.null').order('updated_at',{ascending:false})
  ])
  if(exams.error||activities.error)throw exams.error||activities.error
  const examIds=exams.data.map(exam=>exam.id)
  const recipients=examIds.length ? await db.from('course_exam_recipient').select('exam_id').eq('student_id',studentId).in('exam_id',examIds) : {data:[],error:null}
  if(recipients.error) throw recipients.error
  const eligible=new Set(recipients.data.map(row=>row.exam_id))
  const attempts=await db.from('course_attempt').select('exam_id,answers').eq('student_id',studentId).in('exam_id',(exams.data??[]).map(e=>e.id))
  if(attempts.error)throw attempts.error

  const today = new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Seoul'}).format(new Date())
  return { today, own, weeks: weeks ?? [], courseWeeks:weeks.filter(w=>exams.data.some(e=>e.week_id===w.id && eligible.has(e.id))).map(w=>w.id), exams: exams.data.filter(exam=>eligible.has(exam.id)), activities: activities.data, attempts: attempts.data, weekIds }
})

export async function courseVocabHistory(studentId:string, periodId?:string) {
  const course = await loadCourse(studentId,periodId)
  if (!course) return []
  const db = createServiceClient()
  const tests = await db.from('vocab_test').select('id,title,week_id').in('week_id',course.weekIds).order('created_at')
  if (tests.error) throw tests.error
  if (!tests.data.length) return []
  const checks = await db.from('course_vocab_check').select('test_id,marked_items,online_rounds')
    .eq('student_id',studentId).in('test_id',tests.data.map(test=>test.id))
  if (checks.error) throw checks.error
  if (!checks.data.length) return []
  const source = await db.from('vocab_test_item').select('id,vocab_test_id,vocab_word(english_word,correct_answer),vocab_word_variant(word,meaning)')
    .in('vocab_test_id',checks.data.map(check=>check.test_id))
  if (source.error) throw source.error
  return course.weeks.flatMap(week => tests.data.filter(test=>test.week_id===week.id).flatMap(test => {
    const check = checks.data.find(row=>row.test_id===test.id)
    if (!check) return []
    const marks = check.marked_items as SelfMark[]
    const rounds = check.online_rounds as QuizRound[]
    const words = (source.data as unknown as (SourceItem & {vocab_test_id:string})[]).filter(row=>row.vocab_test_id===test.id).map(row=>({
      id:row.id, word:row.vocab_word_variant?.word ?? row.vocab_word?.english_word ?? '',
      meaning:row.vocab_word_variant?.meaning ?? row.vocab_word?.correct_answer ?? '',
    }))
    return [{id:test.id,title:test.title,week:week.week_number,marks,rounds,mistakes:vocabMistakes(marks,rounds,words)}]
  }))
}

export async function courseExamOverview(studentId:string, periodId?:string) {
  const course = await loadCourse(studentId,periodId)
  if (!course?.courseWeeks.length) return undefined
  let wrong = 0
  for (const exam of course.exams) {
    const attempt = course.attempts.find(a=>a.exam_id===exam.id)
    if (attempt && (course.own || exam.results_public)) wrong += gradeCourseAttempt(exam.items as CourseItem[],attempt.answers).wrong.length
  }
  return {wrong,weekIds:course.courseWeeks}
}

type Course = NonNullable<Awaited<ReturnType<typeof loadCourse>>>

function TaskLink({href,children}:{href:string;children:string}) {
  return <Link href={href} prefetch={false} className="mt-2 flex min-h-12 items-center justify-between rounded-xl bg-primary px-4 font-bold text-primary-foreground">
    {children}<ChevronRight size={20} aria-hidden="true"/>
  </Link>
}

async function WeeklyWork({course,studentId}:{course:Course;studentId:string}) {
  const {weeks, own, exams, attempts, today} = course
  const started = weeks.filter(w=>w.start_date<=today)
  if (!started.length) return null
  const current = new Set(started.filter(w=>Date.parse(today)-Date.parse(w.start_date)<7*86400000).map(w=>w.id))
  const db = createServiceClient()
  const tests = await db.from('vocab_test').select('id,title,week_id,vocab_test_item(id,test_number)')
    .in('week_id',started.map(w=>w.id)).eq('is_active',true)
  if (tests.error) throw tests.error
  const checks = tests.data.length ? await db.from('course_vocab_check').select('test_id,marked_items,revision,online_rounds')
    .eq('student_id',studentId).in('test_id',tests.data.map(t=>t.id)) : {data:[],error:null}
  if (checks.error) throw checks.error
  if (!tests.data.length && !course.courseWeeks.length) return null
  const tasks = started.flatMap(week=>{
    const mocks = exams.filter(e=>e.week_id===week.id).map(exam=>{
      const pending = !attempts.some(a=>a.exam_id===exam.id)
      return {id:exam.id,week:week.id,pending,body:<>
        <p className="text-xs font-semibold text-[var(--share-muted)]">{week.week_number}주차 · 모의고사</p>
        <h3 className="font-bold">{exam.title}</h3>
        {pending && own ? <TaskLink href={'/course/task/omr/'+exam.id}>답안지 열기</TaskLink>
          : <p className="text-sm">{pending?'OMR 미제출':'OMR 제출 완료'}</p>}
      </>}
    })
    const vocab = tests.data.filter(t=>t.week_id===week.id && t.vocab_test_item.length).map(test=>{
      const check = checks.data.find(c=>c.test_id===test.id)
      const rounds = (check?.online_rounds ?? []) as QuizRound[]
      const last = rounds.at(-1)
      const status = last ? roundStatus(last,rounds.length-1) : check ? ((check.marked_items as SelfMark[]).some(m=>m.missed)?'retry':'passed') : null
      const pending = status!=='passed' && status!=='review'
      const label = status==='open' ? (rounds.length>1?'재시험 이어 풀기':'단어시험 이어 풀기') : '종이시험 오답 체크'
      const start = check && (!last || (rounds.length===1 && status==='open')) ? 'vocabStart' : status==='retry' ? 'vocabRetry' : null
      return {id:test.id,week:week.id,pending,body:<>
        <p className="text-xs font-semibold text-[var(--share-muted)]">{week.week_number}주차 · 단어시험</p>
        <h3 className="font-bold">{test.title}</h3>
        {own && pending ? (start
          ? <ActionForm fields={{op:start,classId:week.class_id,weekId:week.id,testId:test.id,revision:String(check?.revision)}} submitAction={startWordTask}
              label={start==='vocabRetry'?'오답 '+last?.filter(i=>i.verdict==='wrong').length+'개 다시 풀기':'종이시험 결과 확인'}/>
          : <TaskLink href={'/course/task/vocab/'+test.id}>{label}</TaskLink>)
          : <p className="text-sm">{status==='passed'?(rounds.length>1?'재시험 '+(rounds.length-1)+'회 통과':'통과'):status==='review'?'조교 확인 중':status==='retry'?'재시험 대상':status==='open'?'응시 중':check?'종이시험 확인':'자가채점 대기'}</p>}
      </>}
    })
    return [...vocab,...mocks]
  })
  const thisWeek = tasks.filter(t=>current.has(t.week) && (!own || t.pending))
  const past = tasks.filter(t=>!current.has(t.week) && (!own || t.pending))
  const remaining = thisWeek.filter(t=>t.pending).length
  if (!thisWeek.length && !past.length) return null
  return <Card title={own?'이번 주 할 일':'이번 주 진행 상황'} aside={(own?'':'남은 할 일 ')+remaining+'개'}><div className="grid gap-3">
    {thisWeek.map(t=><div key={t.id} className="rounded-[14px] bg-[var(--share-box-on-card)] p-3">{t.body}</div>)}
    {past.length>0 && <details><summary className="min-h-11 cursor-pointer font-bold">지난 주차 남은 할 일 {past.length}개</summary>
      {past.map(t=><div key={t.id} className="py-2">{t.body}</div>)}</details>}
  </div></Card>
}

type View = 'home' | 'score' | 'analysis' | 'wrongnote'
export async function CourseSummary({ studentId, periodId, view = 'home' }: { studentId: string; periodId?: string; view?: View }) {
  const course = await loadCourse(studentId, periodId)
  if (!course) return null
  const { own, weeks, exams, activities, attempts } = course
  if (view !== 'home') {
    const results = exams.flatMap(exam => {
      const attempt = attempts.find(row => row.exam_id === exam.id)
      if (!attempt || (!own && !exam.results_public)) return []
      const items = exam.items as CourseItem[]
      return [{ exam, items, result: gradeCourseAttempt(items, attempt.answers) }]
    })
    if (!exams.length) return course.courseWeeks.length ? <p>이 기간에 배정된 모의고사가 없어요.</p> : null
    if (!results.length) return <p>아직 확인할 수 있는 모의고사 결과가 없어요.</p>
    if (view === 'wrongnote' && !own) return null
    if (view === 'score') return <section className="grid gap-3">
      <h2 className="text-[15px] font-extrabold">모의고사 성적 기록</h2>
      {results.map(({exam,result,items}) => {
        const wrongNumbers = new Set(result.wrong.map(q=>q.number))
        return <article key={exam.id} className="rounded-[20px] bg-[var(--share-card)] p-5">
          <h3 className="text-sm font-bold">{exam.title}</h3>
          <div className="my-3 flex items-baseline gap-2 tabular-nums"><strong className="text-[32px] leading-none tracking-tight">{result.score}</strong><span className="text-sm font-bold text-[var(--share-muted)]">/ {result.total}점</span>{result.grade && <b>{result.grade}등급</b>}</div>
          <div aria-hidden="true" className="flex gap-0.5">{items.map((_,i)=><span key={i} className={'h-2 min-w-0 flex-1 rounded-sm '+(wrongNumbers.has(i+1)?'bg-[var(--share-red)]':'bg-[var(--share-blue)]')}/>)}</div>
          <div className="mt-2 flex gap-4 text-xs font-semibold text-[var(--share-body2)]"><span>정답 {result.correct}개</span><span>오답 {result.wrong.length}개</span></div>
        </article>
      })}
    </section>
    if (view==='analysis') return <section className="grid gap-3 rounded-[20px] bg-[var(--share-card)] p-5">
      <h2 className="font-bold">모의고사 학습 분석</h2><CourseTypeAnalysis typePracticeHref={own?type=>'/course/practice/type?'+new URLSearchParams({type,...(periodId?{periodId}:{})}):undefined} practiceHref={own?(id,n)=>`/course/review/${id}/${n}?practice=type`:undefined} results={[...results].reverse().sort((a,b)=>{
        const date=(weekId:string)=>weeks.find(w=>w.id===weekId)?.start_date??''
        return date(a.exam.week_id).localeCompare(date(b.exam.week_id))
      })}/></section>
    return <section className="grid gap-3"><h2 className="font-bold">모의고사 오답노트</h2>
      {results.map(({exam,result})=><CourseWrongExam key={exam.id} exam={exam} result={result}/>)}</section>
  }
  return <>{await WeeklyWork({course,studentId})}
    {(own || exams.length>0 || activities.length>0) && <section className="grid gap-3 rounded-[20px] bg-[var(--share-card)] p-5">
    <div className="flex items-center justify-between"><h2 className="font-extrabold">수능반 수업</h2>{own?<Link href="/course/account" className="text-xs">내 계정</Link>:<Link href="/course" className="text-xs">학생 로그인</Link>}</div>
    {(weeks??[]).map(week=>{
      const list=exams.filter(e=>e.week_id===week.id && attempts.some(a=>a.exam_id===e.id))
      const tasks=activities.filter(t=>t.week_id===week.id&&t.kind!=='question')
      if(!list.length&&!tasks.length)return null
      const fields={classId:week.class_id,weekId:week.id}
      return <div key={week.id} className="grid gap-3 border-t border-[var(--share-line)] pt-3"><b>{week.week_number}주차</b>
        {list.map(exam=>{
          const items=exam.items as CourseItem[]
          const attempt=attempts.find(a=>a.exam_id===exam.id)
          const result=attempt&&(own||exam.results_public)?gradeCourseAttempt(items,attempt.answers):null
          return <details key={exam.id} className="rounded-xl bg-[var(--share-box)] p-3"><summary className="cursor-pointer font-bold">{exam.title} · {items.length}문항 · 제출 완료</summary>
            {result?<div className="mt-2"><b>{result.score}/{result.total}점 · {result.correct}개 정답 {result.grade&&' · '+result.grade+'등급'}</b>
              {own&&<><p>유형별 오답</p>{Array.from(new Set(items.map(q=>q.type))).map(type=><p key={type}>{type} · 오답 {result.wrong.filter(q=>q.type===type).length} / {items.filter(q=>q.type===type).length}</p>)}
              {result.wrong.map(q=><WrongItem key={q.number} exam={exam} question={q}/>)}</>}
            </div>:'결과 공개 대기'}
          </details>
        })}
        {tasks.map(t=><details key={t.id}><summary>{kinds[t.kind]} · {t.title} {t.student_id&&t.kind!=='makeup'&&' · '+states[t.state]}</summary>
          {own&&t.url&&<a className="underline" href={t.url} target="_blank" rel="noreferrer">{t.kind==='makeup'?'보강 영상 열기':'자료 열기'}</a>}
          {own&&t.kind!=='makeup'&&t.response&&<p>{t.response}</p>}{own&&t.staff_note&&<p>담당자 · {t.staff_note}</p>}
          {own&&t.kind==='homework'&&t.state!=='confirmed'&&<ActionForm fields={{...fields,op:'respond',activity:t.id,version:t.updated_at}} label="숙제 제출">
            {t.kind==='homework'&&<textarea name="response" aria-label="숙제 내용" required maxLength={3000} defaultValue={t.response||''}/>}
          </ActionForm>}
        </details>)}
      </div>})}
  </section>}</>
}
