import { pendingMock, type MockRound } from '@/lib/mock-retries'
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
const loadWeeks = cache(async (studentId: string, periodId?: string, parent=false) => {
  const [account,classes]=await Promise.all([parent?null:studentAccount(),activeClasses(studentId)])
  const own=!parent && account===studentId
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
  return {weeks,weekIds,own}
})

export const loadCourse = cache(async (studentId:string,periodId?:string,parent=false)=>{
  const scope=await loadWeeks(studentId,periodId,parent)
  if (!scope) return null
  const {weeks,weekIds,own}=scope
  const db=createServiceClient()
  const [exams,activities]=await Promise.all([
    db.from('course_exam').select('id,week_id,title,items,results_public,package_name').in('week_id',weekIds).order('created_at',{ascending:false}),
    db.from('course_activity').select('*').in('week_id',weekIds).or('student_id.eq.'+studentId+',student_id.is.null').order('updated_at',{ascending:false})
  ])
  if(exams.error||activities.error)throw exams.error||activities.error
  const examIds=exams.data.map(exam=>exam.id)
  const [recipients,attempts]=await Promise.all([
    examIds.length ? db.from('course_exam_recipient').select('exam_id').eq('student_id',studentId).in('exam_id',examIds) : {data:[],error:null},
    examIds.length ? db.from('course_attempt').select('*').eq('student_id',studentId).in('exam_id',examIds) : {data:[],error:null},
  ])
  if(recipients.error) throw recipients.error
  const eligible=new Set(recipients.data.map(row=>row.exam_id))
  if(attempts.error)throw attempts.error

  const today = new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Seoul'}).format(new Date())
  return { today, own, weeks: weeks ?? [], courseWeeks:weeks.filter(w=>exams.data.some(e=>e.week_id===w.id && eligible.has(e.id))).map(w=>w.id), exams: exams.data.filter(exam=>eligible.has(exam.id)), activities: activities.data, attempts: attempts.data, weekIds }
})

export async function courseVocabHistory(studentId:string, periodId?:string, parent=false) {
  const course = await loadWeeks(studentId,periodId,parent)
  if (!course) return []
  const db = createServiceClient()
  const tests = await db.from('vocab_test').select('id,title,week_id').in('week_id',course.weekIds).order('created_at')
  if (tests.error) throw tests.error
  if (!tests.data.length) return []
  const checks = await db.from('course_vocab_check').select('test_id,marked_items,online_rounds,updated_at')
    .eq('student_id',studentId).in('test_id',tests.data.map(test=>test.id))
  if (checks.error) throw checks.error
  if (!checks.data.length) return []
  const source = parent ? {data:[],error:null} : await db.from('vocab_test_item').select('id,vocab_test_id,vocab_word(english_word,correct_answer),vocab_word_variant(word,meaning)')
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
    return [{updated:check.updated_at,id:test.id,title:test.title,week:week.week_number,marks,rounds,mistakes:parent?[]:vocabMistakes(marks,rounds,words)}]
  })).sort((a,b)=>Date.parse(b.updated)-Date.parse(a.updated))
}

export async function courseExamOverview(studentId:string, periodId?:string, parent=false) {
  const course = await loadCourse(studentId,periodId,parent)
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

const WeeklyWork = cache(async (course:Course,studentId:string,all=false) => {
  const {weeks, own, exams, attempts, today} = course
  const started = weeks.filter(w=>w.start_date<=today)
  if (!started.length) return null
  const current = new Set(started.filter(w=>Date.parse(today)-Date.parse(w.start_date)<7*86400000).map(w=>w.id))
  const db = createServiceClient()
  const tests = await db.from('vocab_test').select('id,title,week_id,vocab_test_item(id,test_number)')
    .in('week_id',started.map(w=>w.id)).eq('is_active',true).order('created_at',{ascending:false})
  if (tests.error) throw tests.error
  const checks = tests.data.length ? await db.from('course_vocab_check').select('test_id,marked_items,revision,online_rounds')
    .eq('student_id',studentId).in('test_id',tests.data.map(t=>t.id)) : {data:[],error:null}
  if (checks.error) throw checks.error
  if (!tests.data.length && !course.courseWeeks.length) return null
  const tasks = started.flatMap(week=>{
    const mocks = exams.filter(e=>e.week_id===week.id).slice(0,all?undefined:1).map(exam=>{
      const attempt=attempts.find(a=>a.exam_id===exam.id)
      const rounds:MockRound[]|undefined=attempt?.retry_rounds
      const left=rounds&&(own||exam.results_public)?pendingMock(exam.items,attempt!.answers,rounds).length:0
      const pending=!attempt||left>0
      const grade=attempt&&(own||exam.results_public)?gradeCourseAttempt(exam.items,attempt.answers):null
      const state=!attempt?'OMR 미제출':!grade?'공개 대기':left?'오답 '+left+'개':rounds?.length?rounds.length+'차 통과':'제출 완료'
      return {id:exam.id,week:week.id,pending,body:<>
        <div className="flex items-center justify-between gap-2 text-sm"><b>모의고사</b>
          <span className="font-bold text-[var(--share-blue-deep)]">{grade&&grade.score+' / '+grade.total+'점 · '}{state}</span></div>
        <p className="mt-1 break-words text-xs text-[var(--share-muted)]">{exam.title}</p>
        {pending && own && <TaskLink href={'/course/task/omr/'+exam.id}>{attempt?(rounds!.length+1)+'차 재시험 시작':'답안지 열기'}</TaskLink>}
      </>}
    })
    const vocab = tests.data.filter(t=>t.week_id===week.id && t.vocab_test_item.length).slice(0,all?undefined:1).map(test=>{
      const check = checks.data.find(c=>c.test_id===test.id)
      const rounds = (check?.online_rounds ?? []) as QuizRound[]
      const last = rounds.at(-1)
      const status = last ? roundStatus(last,rounds.length-1) : check ? ((check.marked_items as SelfMark[]).some(m=>m.missed)?'retry':'passed') : null
      const pending = status!=='passed' && status!=='review'
      const label = status==='open' ? (rounds.length>1?(rounds.length-1)+'차 재시험 이어 풀기':'단어시험 이어 풀기') : '종이시험 오답 체크'
      const start = check && !last ? 'vocabStart' : status==='retry' ? 'vocabRetry' : null
      const marks=check?.marked_items as SelfMark[]|undefined
      const wrong=last?last.filter(i=>i.verdict==='wrong').length:marks?.filter(m=>m.missed).length
      const state=status==='passed'?(rounds.length>1?(rounds.length-1)+'차 통과':'통과'):status==='review'?'조교 확인 중':status==='retry'?'오답 '+wrong+'개':status==='open'?'응시 중':'입력 전'
      return {id:test.id,week:week.id,pending,body:<>
        <div className="flex items-center justify-between gap-2 text-sm"><b>단어시험</b>
          <span className="font-bold text-[var(--share-blue-deep)]">{marks&&marks.filter(m=>!m.missed).length+' / '+marks.length+'개 · '}{state}</span></div>
        <p className="mt-1 break-words text-xs text-[var(--share-muted)]">{test.title}</p>
        {own && pending ? (start
          ? <ActionForm fields={{op:start,classId:week.class_id,weekId:week.id,testId:test.id,revision:String(check?.revision)}} submitAction={startWordTask}
              label={start==='vocabRetry'?rounds.length+'차 재시험 · 오답 '+last?.filter(i=>i.verdict==='wrong').length+'개 다시 풀기':'종이시험 결과 확인'}/>
          : <TaskLink href={'/course/task/vocab/'+test.id}>{label}</TaskLink>)
          : null}
      </>}
    })
    return [...mocks,...vocab]
  })
  const thisWeek = tasks.filter(t=>current.has(t.week))
  const past = tasks.filter(t=>!current.has(t.week) && (!own || t.pending))
  const remaining = thisWeek.filter(t=>t.pending).length
  const extra=!all&&started.some(w=>exams.filter(e=>e.week_id===w.id).length>1||tests.data.filter(t=>t.week_id===w.id&&t.vocab_test_item.length).length>1)
  if (!thisWeek.length && !past.length) return null
  return <Card title={own?'이번 주 할 일':'이번 주 시험'} aside={own?(remaining?remaining+'개':thisWeek.length?'이번 주 완료':'이번 주 시험 없음'):'최초 성적 · 재시험 현황'}><div className="grid gap-3">
    {started.filter(w=>thisWeek.some(t=>t.week===w.id)).map(w=><div key={w.id}>
      <p className="mb-1 text-xs font-bold text-[var(--share-muted)]">{w.week_number}주차</p>
      <div className="divide-y divide-[var(--share-line)]">{thisWeek.filter(t=>t.week===w.id).map(t=><div key={t.id} className="py-3 last:pb-0">{t.body}</div>)}</div>
    </div>)}
    {extra&&<p className="text-xs text-[var(--share-muted)]">같은 주차의 다른 시험은 {own?'시험':'주간기록'} 탭에서 확인하세요.</p>}
    {past.length>0 && <details><summary className="min-h-11 cursor-pointer font-bold">{own?'지난 주차 남은 할 일':'지난 주차 기록'} {past.length}개</summary>
      {past.map(t=><div key={t.id} className="py-2"><p className="text-xs text-[var(--share-muted)]">{started.find(w=>w.id===t.week)?.week_number}주차</p>{t.body}</div>)}</details>}
  </div></Card>
})

type View = 'allTasks' | 'lessons' | 'tasks' | 'home' | 'score' | 'analysis' | 'wrongnote'
export async function CourseSummary({ studentId, periodId, parent=false, view = 'home' }: { parent?:boolean; studentId: string; periodId?: string; view?: View }) {
  const course = await loadCourse(studentId, periodId,parent)
  if (!course) return null
  const { own, weeks, exams, activities, attempts } = course
  if(view==='allTasks')return WeeklyWork(course,studentId,true)
  if (view==='tasks') return (await WeeklyWork(course,studentId)) ?? <Card title={own?'이번 주 할 일':'이번 주 시험'}><p className="text-sm">이번 주에 등록된 시험이 없어요.</p></Card>
  if (view !== 'home' && view !== 'lessons') {
    const results = exams.flatMap(exam => {
      const attempt = attempts.find(row => row.exam_id === exam.id)
      if (!attempt || (!own && !exam.results_public)) return []
      const items = exam.items as CourseItem[]
      return [{ exam, items, rounds:attempt.retry_rounds as MockRound[]|undefined, result: gradeCourseAttempt(items, attempt.answers) }]
    })
    if (!exams.length) return course.courseWeeks.length ? <p>이 기간에 배정된 모의고사가 없어요.</p> : null
    if (!results.length) return <p>아직 확인할 수 있는 모의고사 결과가 없어요.</p>
    if (view === 'wrongnote' && !own) return null
    if (view === 'score') return <section className="grid gap-3">
      <h2 className="text-[15px] font-extrabold">모의고사 성적 기록</h2>
      {results.map(({exam,result,items,rounds}) => {
        const left=rounds?.at(-1)?.remaining.length??result.wrong.length
        const week=weeks.find(w=>w.id===exam.week_id)
        const wrongNumbers = new Set(result.wrong.map(q=>q.number))
        return <article key={exam.id} className="rounded-[20px] bg-[var(--share-card)] p-5">
          <p className="mb-1 text-xs font-semibold text-[var(--share-muted)]">{week?.week_number}주차 · 최초 모의고사</p>
          <h3 className="text-sm font-bold">{exam.title}</h3>
          <div className="my-3 flex items-baseline gap-2 tabular-nums"><strong className="text-[32px] leading-none tracking-tight">{result.score}</strong><span className="text-sm font-bold text-[var(--share-muted)]">/ {result.total}점</span>{result.grade && <b>{result.grade}등급</b>}</div>
          <div aria-hidden="true" className="flex gap-0.5">{items.map((_,i)=><span key={i} className={'h-2 min-w-0 flex-1 rounded-sm '+(wrongNumbers.has(i+1)?'bg-[var(--share-red)]':'bg-[var(--share-blue)]')}/>)}</div>
          <div className="mt-2 flex gap-4 text-xs font-semibold text-[var(--share-body2)]"><span>정답 {result.correct}개</span><span>오답 {result.wrong.length}개</span></div>
          {rounds&&result.wrong.length>0&&<div className="mt-3 rounded-[14px] bg-[var(--share-box)] p-3 text-sm">
            <b>{left?(rounds.length+1)+'차 재시험 대기 · 남은 오답 '+left+'개':rounds.length+'차 재시험 통과'}</b>
            {rounds.length>0&&<details><summary className="min-h-11 cursor-pointer py-3">재시험 기록 보기 · {rounds.length}회</summary>
              {rounds.map((r,i)=><p key={i} className="py-1">{i+1}차 · 정답 {r.answers.length-r.remaining.length}/{r.answers.length} · {r.remaining.length?'오답 '+r.remaining.length+'개':'통과'}</p>)}
            </details>}
          </div>}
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
  return <>{view==='home'&&await WeeklyWork(course,studentId)}
    {(own || exams.length>0 || activities.length>0) && <section className="grid gap-3 rounded-[20px] bg-[var(--share-card)] p-5">
    <div className="flex items-center justify-between"><h2 className="font-extrabold">{view==='lessons'?'주차별 자료와 과제':'수능반 수업'}</h2>{own?<Link href="/course/account" className="text-xs">내 계정</Link>:<Link href="/course" className="text-xs">학생 로그인</Link>}</div>
    {view==='lessons' && !activities.some(t=>t.kind!=='question') && !attempts.length && <p className="text-sm">등록된 자료나 과제가 없어요.</p>}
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
