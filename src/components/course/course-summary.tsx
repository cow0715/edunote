import { classifyCourseItems } from '@/lib/course-taxonomy'
import { loadCourseTags } from '@/lib/course-taxonomy-server'
import { CourseRecords } from './course-records'
import { pendingMock, type MockRound } from '@/lib/mock-retries'
import { Card } from '@/app/share/[token]/share-components'
import { ATT_DOT, ATT_LABEL_KO } from '@/app/share/[token]/share-tokens'
import { fmtShortDate } from '@/app/share/[token]/share-utils'
import { CourseTypeAnalysis, CourseExamHistory, CourseWrongNote, WrongItem, groupCourseTypes } from './course-type-analysis'
import { startWordTask } from '@/app/course/start-word-task'
import { roundStatus, vocabMistakes, type SelfMark, type SourceItem, type QuizRound } from '@/lib/course-vocab-quiz'
import { cache, type ReactNode } from 'react'
import Link from 'next/link'
import { isWeekInPeriod } from '@/lib/class-periods'
import { activeClasses, studentAccount } from '@/lib/course-access'
import { gradeCourseAttempt, validCourseAnswers, type CourseItem } from '@/lib/course-exam'
import { createServiceClient } from '@/lib/supabase/service'
import { ActionForm } from './action-form'
import { ChevronRight, CircleCheck, Circle } from 'lucide-react'
import { summary, type Sheet } from '@/lib/homework-sheet'

const states:Record<string,string>={open:'대기',submitted:'확인 대기',confirmed:'확인 완료',revise:'보완 요청'}
const kinds:Record<string,string>={homework:'숙제',makeup:'보강',question:'질문',material:'자료'}
const loadWeeks = cache(async (studentId: string, periodId?: string, parent=false) => {
  const [account,classes]=await Promise.all([parent?null:studentAccount(),activeClasses(studentId)])
  const own=!parent && account===studentId
  if(!classes.length)return null
  const db=createServiceClient()
  const [weekRows, periods, classRows] = await Promise.all([
    db.from('week').select('id,class_id,week_number,start_date,vocab_list_public').in('class_id',classes).order('start_date',{ascending:false}),
    db.from('class_period').select('*').in('class_id',classes),
    db.from('class').select('id,class_type,teacher_id').in('id',classes),
  ])
  if (weekRows.error || periods.error || classRows.error) throw weekRows.error || periods.error || classRows.error
  const regular = classRows.data.filter(row => row.class_type === 'regular').map(row => row.id)
  const selectedClasses = regular.length ? regular : classes
  const selectedPeriods = periods.data.filter(period => periodId ? period.id === periodId : period.is_current && selectedClasses.includes(period.class_id))
  const weeks = weekRows.data.filter(week => selectedPeriods.some(period => isWeekInPeriod(week,period)) ||
    (!periodId && selectedClasses.includes(week.class_id) && !periods.data.some(period => period.class_id === week.class_id)))
  const weekIds=(weeks??[]).map(w=>w.id)
  if(!weekIds.length)return null
  const teachers = new Map<string,string>(classRows.data.map(row=>[row.id,row.teacher_id]))
  return {weeks,weekIds,own,teachers}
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
  // A student may attend classes belonging to different teachers. Resolve labels only
  // against the owner of each paper, once per teacher, in parallel with submissions.
  const teacherByWeek = new Map(weeks.map(week => [week.id,scope.teachers.get(week.class_id)]))
  const owners = new Set(exams.data.flatMap(exam => {
    const teacher = teacherByWeek.get(exam.week_id)
    return teacher ? [teacher] : []
  }))
  const [recipients,attempts,catalogs]=await Promise.all([
    examIds.length ? db.from('course_exam_recipient').select('exam_id').eq('student_id',studentId).in('exam_id',examIds) : {data:[],error:null},
    examIds.length ? db.from('course_attempt').select('*').eq('student_id',studentId).in('exam_id',examIds) : {data:[],error:null},
    Promise.all(Array.from(owners,async teacher => [teacher,await loadCourseTags(teacher)] as const)),
  ])
  if(recipients.error) throw recipients.error
  const eligible=new Set(recipients.data.map(row=>row.exam_id))
  if(attempts.error)throw attempts.error

  const today = new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Seoul'}).format(new Date())
  const tags = new Map(catalogs)
  const papers = exams.data.filter(exam => eligible.has(exam.id)).map(exam => {
    const teacher = teacherByWeek.get(exam.week_id)
    const items = classifyCourseItems(exam.items as CourseItem[], (teacher && tags.get(teacher)) || [])
    return {...exam, items}
  })
  const courseWeeks = weeks.filter(w => papers.some(e => e.week_id === w.id)).map(w => w.id)
  return {today, own, weeks, courseWeeks, exams:papers, activities:activities.data, attempts:attempts.data, weekIds}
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
  const source = parent ? {data:[],error:null} : await db.from('vocab_test_item').select('id,vocab_test_id,vocab_word_id,vocab_word(english_word,correct_answer,synonyms,antonyms,example_sentence,example_translation),vocab_word_variant(word,meaning)')
    .in('vocab_test_id',checks.data.map(check=>check.test_id))
  if (source.error) throw source.error
  return course.weeks.flatMap(week => tests.data.filter(test=>test.week_id===week.id).flatMap(test => {
    const check = checks.data.find(row=>row.test_id===test.id)
    if (!check) return []
    const marks = check.marked_items as SelfMark[]
    const rounds = check.online_rounds as QuizRound[]
    const words = (source.data as unknown as (SourceItem & {vocab_test_id:string;vocab_word_id:string;vocab_word:import('./vocab-history').WordExtras|null})[]).filter(row=>row.vocab_test_id===test.id).map(row=>({
      wordId:week.vocab_list_public ? row.vocab_word_id : undefined,
      extras:week.vocab_list_public && !row.vocab_word_variant ? row.vocab_word : null,
      id:row.id, word:row.vocab_word_variant?.word ?? row.vocab_word?.english_word ?? '',
      meaning:row.vocab_word_variant?.meaning ?? row.vocab_word?.correct_answer ?? '',
    }))
    const status = new Map(marks.filter(mark=>mark.missed).map(mark=>[mark.id,false]))
    for (const round of rounds) for (const item of round) {
      if (item.verdict==='wrong') status.set(item.id,false)
      else if (item.verdict==='correct' && status.has(item.id)) status.set(item.id,true)
    }
    const reviews = words.flatMap(w=>w.wordId && status.has(w.id) ? [{wordId:w.wordId,completed:status.get(w.id) === true}] : [])
    const mistakes = parent?[]:vocabMistakes(marks,rounds,words).map(item=>({
      ...item,extras:words.find(w=>w.word===item.word && w.meaning===item.meaning)?.extras,
    }))
    return [{updated:check.updated_at,id:test.id,title:test.title,week:week.week_number,marks,rounds,showWords:!!week.vocab_list_public,mistakes,reviews}]
  })).sort((a,b)=>Date.parse(b.updated)-Date.parse(a.updated))
}

export async function courseExamOverview(studentId:string, periodId?:string, parent=false) {
  const course = await loadCourse(studentId,periodId,parent)
  if (!course?.courseWeeks.length) return undefined
  const wrong = visibleResults(course).reduce((sum, row) => sum + row.result.wrong.length, 0)
  return {wrong,weekIds:course.courseWeeks}
}

type Course = NonNullable<Awaited<ReturnType<typeof loadCourse>>>

// 최초 제출 한 건을 성적, 오답노트, 추이에서 공유한다. 보호자는 공개된 시험만 본다.
const visibleResults = cache((course: Course) => {
  const attempts = new Map(course.attempts.map(row => [row.exam_id, row]))
  const weeks = new Map(course.weeks.map(week => [week.id, week]))
  return course.exams.flatMap(exam => {
    const attempt = attempts.get(exam.id)
    const items = exam.items as CourseItem[]
    if (!attempt || (!course.own && !exam.results_public) || !items.length ||
      !validCourseAnswers(attempt.answers, items.length)) return []
    const week = weeks.get(exam.week_id)
    return [{
      exam, items, week: week?.week_number, date: week?.start_date ?? '',
      rounds: (week?.start_date && week.start_date <= course.today ? attempt.retry_rounds : undefined) as MockRound[] | undefined,
      result: gradeCourseAttempt(items, attempt.answers),
    }]
  })
})

function TaskLink({href,children}:{href:string;children:string}) {
  return <Link href={href} prefetch={false} className="mt-2 flex min-h-12 items-center justify-between rounded-xl bg-[var(--share-blue-solid)] px-4 text-sm font-bold text-[var(--share-on-solid)]">
    {children}<ChevronRight size={20} aria-hidden="true"/>
  </Link>
}

type WeeklySheet = Sheet & {week_id:string}

function TaskIndicator({done}:{done:boolean}) {
  return done ? <CircleCheck size={17} className="shrink-0 text-[var(--share-blue-deep)]" aria-hidden/>
    : <Circle size={17} className="shrink-0 text-[var(--share-muted2)]" aria-hidden/>
}

type WeeklyOverview = {
  attendance: {class_id:string; date:string; status:'present'|'absent'|'late'}[]
  familySheets?: WeeklySheet[]
}
type WorkRow = {
  id: string
  week: string
  pending: boolean
  body: ReactNode
  status: 'input' | 'retry' | 'review' | 'open' | 'done' | 'unpublished' | 'missing' | 'homework'
  name: string
  remaining?: number
}

function familyHeadline(rows: WorkRow[]) {
  const exams = rows.filter(row => row.status === 'input' || row.status === 'open' || row.status === 'retry')
  const sheet = rows.find(row => row.status === 'homework')
  const homework = sheet?.remaining ? '숙제 '+sheet.remaining+'개' : ''
  if (exams.length > 1) {
    if (exams.every(row => row.status === 'retry')) return '두 시험 모두 재시험이 남았어요.'
    if (exams.every(row => row.status === 'input')) return '두 시험 모두 입력 전이에요.'
    return '두 시험 모두 진행 중이에요.'
  }
  const exam = exams[0]
  if (exam?.status === 'retry') {
    const retry = exam.name === '단어시험' ? '단어 재시험' : '모의고사 재시험'
    return retry + (homework ? '과 '+homework+'가' : '이') + ' 남았어요.'
  }
  if (exam?.status === 'input') return exam.name + (exam.name === '단어시험' ? ' 결과' : ' 답안') + ' 입력 전이에요.'
  if (exam?.status === 'open') return '단어시험에 응시 중이에요.'
  if (rows.some(row => row.status === 'missing')) return '숙제지를 제출하지 않았어요.'
  if (homework) return homework + '가 남았어요.'
  if (rows.some(row => row.status === 'review')) return '조교가 단어시험을 확인 중이에요.'
  if (rows.some(row => row.status === 'unpublished')) return '모의고사 결과 공개 전이에요.'
  if (rows.length === 3 && rows.every(row => row.status === 'done')) return '이번 주 학습을 모두 마쳤어요.'
  return '이번 주 학습 현황'
}

function TaskLine({name, indicator, detail, value, note, warn=false}:{
  name:string; indicator?:boolean; detail?:string; value?:string; note:string; warn?:boolean
}) {
  return <div className="flex min-w-0 items-center gap-2">
    {indicator !== undefined && <TaskIndicator done={indicator}/>}
    <div className="min-w-0 flex-1">
      <b className="text-[15px]">{name}</b>
      {detail && <p className="mt-0.5 text-[12px] leading-relaxed text-[var(--share-muted)] [overflow-wrap:anywhere]">{detail}</p>}
    </div>
    <div className="max-w-[50%] text-right tabular-nums">
      {value && <b className="block text-[15px]">{value}</b>}
      {note && <span className={'block text-[12px] font-semibold '+(warn?'text-[var(--share-red-deep)]':'text-[var(--share-muted)]')}>{note}</span>}
    </div>
  </div>
}

const WeeklyWork = cache(async (course:Course,studentId:string,all=false,sheets?:WeeklySheet[],overview?:WeeklyOverview) => {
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
  const studentHome = own && !all && !!sheets
  const guardianHome = !own && !!overview?.familySheets
  const activeSheets = studentHome ? sheets : guardianHome ? overview?.familySheets : undefined
  if (!tests.data.length && !course.courseWeeks.length && !activeSheets?.length) return null
  const tasks = started.flatMap(week => {
    const mocks = exams.filter(e=>e.week_id===week.id).slice(0,all?undefined:1).map((exam):WorkRow => {
      const attempt=attempts.find(a=>a.exam_id===exam.id)
      const rounds:MockRound[]|undefined=attempt?.retry_rounds
      const left=rounds&&(own||exam.results_public)?pendingMock(exam.items,attempt!.answers,rounds).length:0
      const pending=!attempt||left>0
      const grade=attempt&&(own||exam.results_public)?gradeCourseAttempt(exam.items,attempt.answers):null
      const note = !attempt ? (overview?'답안 입력 전':'OMR 미제출') : !grade ? '공개 대기'
        : left ? (own ? '오답 '+left+'개' : '재시험 대기') : rounds?.length ? rounds.length+'차 재시험 통과' : '제출 완료'
      return {id:exam.id,week:week.id,pending,name:'모의고사',
        status:!attempt?'input':!grade?'unpublished':left?'retry':'done',body:<>
          <TaskLine name="모의고사" detail={exam.title} indicator={studentHome ? !pending : undefined}
            value={grade ? grade.score+' / '+grade.total+'점' : undefined} note={note} warn={left>0}/>
          {pending && own && <TaskLink href={'/course/task/omr/'+exam.id}>{attempt?(rounds!.length+1)+'차 재시험 시작':overview?'모의고사 답안 입력':'답안지 열기'}</TaskLink>}
        </>}
    })
    const vocab = tests.data.filter(t=>t.week_id===week.id && t.vocab_test_item.length).slice(0,all?undefined:1).map((test):WorkRow => {
      const check = checks.data.find(c=>c.test_id===test.id)
      const rounds = (check?.online_rounds ?? []) as QuizRound[]
      const last = rounds.at(-1)
      const marks=check?.marked_items as SelfMark[]|undefined
      const status = last ? roundStatus(last,rounds.length-1) : marks ? (marks.some(m=>m.missed)?'retry':'passed') : 'input'
      const pending = status!=='passed' && status!=='review'
      const label = status==='open' ? (rounds.length>1?(rounds.length-1)+'차 재시험 이어 풀기':'단어시험 이어 풀기') : studentHome ? '단어시험 결과 입력' : '첫 시험 오답 체크'
      const start = check && !last ? 'vocabStart' : status==='retry' ? 'vocabRetry' : null
      const wrong=last?last.filter(i=>i.verdict==='wrong').length:marks?.filter(m=>m.missed).length
      const note = status==='passed' ? (rounds.length>1?(rounds.length-1)+'차 재시험 통과':'통과') : status==='review' ? '조교 확인 중'
        : status==='retry' ? (own?'오답 '+wrong+'개':'재시험 대기') : status==='open' ? '응시 중' : '결과 입력 전'
      return {id:test.id,week:week.id,pending,name:'단어시험',status:status==='passed'?'done':status,body:<>
        <TaskLine name="단어시험" detail={test.title} indicator={studentHome ? !pending : undefined}
          value={marks ? marks.filter(m=>!m.missed).length+' / '+marks.length+'개' : undefined} note={note} warn={status==='retry'}/>
        {own && pending ? (start
          ? <ActionForm fields={{op:start,classId:week.class_id,weekId:week.id,testId:test.id,revision:String(check?.revision)}} submitAction={startWordTask}
              label={start==='vocabRetry'?(studentHome ? '단어 '+rounds.length+'차 재시험 시작' : rounds.length+'차 재시험 · 오답 '+wrong+'개 다시 풀기'):'첫 시험 결과 확인'}/>
          : <TaskLink href={'/course/task/vocab/'+test.id}>{label}</TaskLink>)
          : null}
      </>}
    })
    const sheet=activeSheets?.find(s=>s.week_id===week.id)
    const rows=[...mocks,...vocab]
    if (sheet && (sheet.submitted || current.has(week.id) || guardianHome)) {
      const {done,total,complete,status}=summary(sheet)
      const remaining=sheet.remaining.length
      const showItems = sheet.submitted && remaining>0
      const direct = !!overview && remaining === 1
      rows.push({id:'sheet-'+week.id,week:week.id,name:'숙제',remaining,pending:!complete,
        status:!sheet.submitted?'missing':complete?'done':'homework',body:<>
          <TaskLine name="숙제" indicator={studentHome && sheet.submitted ? complete : undefined}
            detail={showItems && direct ? '남은 범위 · '+sheet.remaining[0] : undefined}
            value={sheet.submitted && total ? done+' / '+total+' 완료' : undefined}
            note={!sheet.submitted?'미제출 · 마감':remaining?'미완료 '+remaining+'개':complete?'':status}
            warn={!complete}/>
          {showItems && direct && studentHome && <p className="mt-1 pl-[25px] text-xs text-[var(--share-muted)]">마친 뒤 조교에게 확인받으세요.</p>}
          {showItems && !direct && <details className="mt-2 rounded-xl bg-[var(--share-box)] px-3 text-sm">
            <summary className="min-h-11 cursor-pointer content-center font-bold">남은 숙제 확인하기</summary>
            <ul>{sheet.remaining.map(item=><li className="py-1 [overflow-wrap:anywhere]" key={item}>{item}</li>)}</ul>
            {studentHome && <p className="py-3 text-xs text-[var(--share-muted)]">보완한 뒤 조교에게 확인받으세요.</p>}
          </details>}
        </>})
    }
    return rows
  })
  const thisWeek = tasks.filter(t=>current.has(t.week) && (!all || !own || t.pending))
  const past = tasks.filter(row => {
    if (current.has(row.week)) return false
    if (guardianHome && thisWeek.length) return row.status === 'homework' && !!row.remaining
    return !own || row.pending
  })
  const tracked = thisWeek.filter(row => row.status !== 'missing')
  const remaining = tracked.filter(t=>t.pending).length
  const pastWeeks = started.filter(w => past.some(t => t.week === w.id))
  const activeWeeks = started.filter(w => thisWeek.some(t => t.week === w.id))
  const extra=!all&&started.some(w=>exams.filter(e=>e.week_id===w.id).length>1||tests.data.filter(t=>t.week_id===w.id&&t.vocab_test_item.length).length>1)
  if (!thisWeek.length && !past.length) return null
  const oneWeek = activeWeeks.length === 1 ? activeWeeks[0] : null
  const attendance = oneWeek && overview?.attendance.find(row => row.class_id === oneWeek.class_id && row.date === oneWeek.start_date)?.status
  const priority = (row:WorkRow) => !row.pending ? 3 : row.status==='missing' ? 2 : row.status==='homework' ? 1 : 0
  const progress = studentHome && tracked.length>0
    ? <span className="shrink-0 text-[13px] font-bold tabular-nums text-[var(--share-blue-deep)]">{tracked.length-remaining} / {tracked.length} 완료</span>
    : own?(remaining?remaining+'개':thisWeek.length?'이번 주 완료':'이번 주 시험 없음'):'최초 성적 · 재시험 현황'
  const title = all && own ? '남은 시험' : own ? '이번 주 할 일' : '이번 주 시험'
  const done = thisWeek.length > 0 && thisWeek.every(row => row.status === 'done')
  const heading = guardianHome && oneWeek ? familyHeadline(thisWeek)
    : studentHome && done ? '이번 주 학습 완료' : title
  const showPast = past.length > 0
  return <Card title={overview?undefined:title} aside={overview?undefined:all&&own?(remaining+past.length)+'개':progress} riseIndex={0}>
    <div className="grid min-w-0 grid-cols-1 gap-3">
      {overview && <div>
        {oneWeek && <div className="mb-2 flex items-center justify-between gap-2 text-xs font-semibold">
          <span className="text-[var(--share-blue-deep)]">{oneWeek.week_number}주차 · {fmtShortDate(oneWeek.start_date)}</span>
          {attendance && <span className="flex items-center gap-1.5 text-[var(--share-muted)]">
            <span aria-hidden className="size-1.5 rounded-full" style={{background:ATT_DOT[attendance]}}/>
            {ATT_LABEL_KO[attendance]}
          </span>}
        </div>}
        <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-1">
          <h2 className="text-[21px] font-bold leading-[1.35] tracking-[-0.025em] text-balance">
            {thisWeek.length ? heading : own ? '지난 주차 할 일' : '지난 수업 기록'}
          </h2>
          {studentHome && tracked.length > 0 && progress}
        </div>
      </div>}
      {studentHome&&tracked.length>0&&<div aria-hidden className="flex gap-1">
        {tracked.map((row,i)=><span key={row.id} className={'h-1 flex-1 rounded-full '+(i<tracked.length-remaining?'bg-[var(--share-blue)]':'bg-[var(--share-line-strong)]')}/>)}
      </div>}
      {activeWeeks.map(w=>{
        const rows = thisWeek.filter(t => t.week===w.id)
        if (studentHome) rows.sort((a,b)=>priority(a)-priority(b))
        return <div key={w.id}>
          {activeWeeks.length > 1 && <p className="mb-1 text-xs font-bold text-[var(--share-muted)]">{w.week_number}주차</p>}
          <div className="divide-y divide-[var(--share-line-strong)]">
            {rows.map((row,i)=><div key={row.id}
              className={'py-3.5 first:pt-1 last:pb-0 [&>form]:pb-0 '+
                (studentHome && i>0 ? '[&>a]:bg-[var(--share-blue-bg)] [&>a]:text-[var(--share-blue-deep)] [&_form_button]:bg-[var(--share-blue-bg)] [&_form_button]:text-[var(--share-blue-deep)]' : '')}>
              {row.body}
            </div>)}
          </div>
        </div>
      })}
      {extra&&<p className="text-xs text-[var(--share-muted)]">같은 주차의 다른 시험은 {own?'시험':'주간기록'} 탭에서 확인하세요.</p>}
      {showPast && <details open={overview && !thisWeek.length ? true : undefined} className="border-t border-[var(--share-line)]">
        <summary className="-mb-2 min-h-11 cursor-pointer content-center text-[13px] font-bold text-[var(--share-body2)]">{own?'지난 주차 남은 할 일 '+past.length+'개':guardianHome && thisWeek.length?'지난 주차 미완료 숙제 · '+pastWeeks.length+'주':'지난 기록 · '+pastWeeks.length+'주'}</summary>
        {pastWeeks.map(w=><div key={w.id} className="mt-3 grid gap-2 rounded-xl bg-[var(--share-box-on-card)] p-3">
          <p className="text-xs font-bold text-[var(--share-muted)]">{w.week_number}주차</p>
          {past.filter(t=>t.week===w.id).map(t=><div key={t.id}>{t.body}</div>)}
        </div>)}
      </details>}
    </div>
  </Card>
})

type View = 'allTasks' | 'lessons' | 'tasks' | 'home' | 'score' | 'analysis' | 'wrongnote'
export async function CourseSummary({ studentId, periodId, parent=false, view = 'home',sheets,overview }: { overview?: WeeklyOverview; sheets?:WeeklySheet[]; parent?:boolean; studentId: string; periodId?: string; view?: View }) {
  const course = await loadCourse(studentId, periodId,parent)
  if (!course) return view==='tasks'?<Card title={parent?'이번 주 시험':'이번 주 할 일'}><p className="text-sm">선택한 기간에 등록된 수업이 없어요.</p></Card>:null
  const { own, weeks, exams, activities, attempts } = course
  if(view==='allTasks')return WeeklyWork(course,studentId,true)
  if (view==='tasks') return (await WeeklyWork(course,studentId,false,sheets,overview)) ?? <Card title={own?'이번 주 할 일':'이번 주 시험'}><p className="text-sm">{own?'이번 주에 등록된 할 일이 없어요.':'이번 주에 등록된 시험이 없어요.'}</p></Card>
  if (view !== 'home' && view !== 'lessons') {
    const results = visibleResults(course)
    if (!exams.length) return course.courseWeeks.length ? <p>이 기간에 배정된 모의고사가 없어요.</p> : null
    if (!results.length && view === 'analysis') return <Card title="모의고사 성적">
      <p className="text-sm text-[var(--share-body2)]">{own
        ? '첫 답안을 제출하면 유형별 정답률과 복습할 문제를 볼 수 있어요.'
        : '이 기간에 공개된 모의고사 결과가 아직 없어요.'}</p>
    </Card>
    if (!results.length) return <p>아직 확인할 수 있는 모의고사 결과가 없어요.</p>
    if (view === 'wrongnote' && !own) return null
    const chronological = [...results].reverse().sort((a, b) => a.date.localeCompare(b.date))
    if (view === 'score') return <section className="grid gap-3">
      <CourseRecords title="모의고사 성적 기록" entries={[...chronological].reverse().map(({exam,result,items,rounds}) => {
        const left=rounds?.at(-1)?.remaining.length??result.wrong.length
        const week=weeks.find(w=>w.id===exam.week_id)
        const wrongNumbers = new Set(result.wrong.map(q=>q.number))
        return {id:'mock-'+exam.id, label:[week ? week.week_number+'주차' : null, exam.title, result.score+'점'].filter(Boolean).join(' · '),
          content:<article id={'mock-'+exam.id} tabIndex={-1} className="scroll-mt-4 rounded-[20px] bg-[var(--share-card)] p-5">
          <p className="mb-1 text-xs font-semibold text-[var(--share-muted)]">{week?.week_number}주차 · 첫 시험</p>
          <h3 className="text-sm font-bold">{exam.title}</h3>
          <div className="my-3 flex items-baseline gap-2 tabular-nums"><strong className="text-[32px] leading-none tracking-tight">{result.score}</strong><span className="text-sm font-bold text-[var(--share-muted)]">/ {result.total}점</span>{result.grade && <b>{result.grade}등급</b>}</div>
          <div aria-hidden="true" className="flex gap-0.5">{items.map((_,i)=><span key={i} className={'h-2 min-w-0 flex-1 rounded-sm '+(wrongNumbers.has(i+1)?'bg-[var(--share-red)]':'bg-[var(--share-blue)]')}/>)}</div>
          <div className="mt-2 flex gap-4 text-xs font-semibold text-[var(--share-body2)]"><span>정답 {result.correct}개</span><span>오답 {result.wrong.length}개</span></div>
          {rounds&&result.wrong.length>0&&<div className="mt-3 rounded-[14px] bg-[var(--share-box)] p-3 text-sm">
            <b>{left?(rounds.length+1)+'차 재시험 대기 · 남은 오답 '+left+'개':rounds.length+'차 재시험 통과'}</b>

          </div>}
        </article>,
          extra:rounds?.length ? <div className="mb-3 rounded-[14px] bg-[var(--share-box)] p-3 text-sm">
            <b>{exam.title} · 재시험 기록</b>
            {rounds.map((r,i)=><p key={i} className="py-1">{i+1}차 · 정답 {r.answers.length-r.remaining.length}/{r.answers.length} · {r.remaining.length?'오답 '+r.remaining.length+'개':'통과'}</p>)}
          </div> : null}
      })}>
        <CourseExamHistory results={chronological} own={own}/>
      </CourseRecords>
    </section>
    if (view === 'analysis') return <CourseTypeAnalysis results={chronological} parent={!own}/>
    return <CourseWrongNote results={[...chronological].reverse()} periodId={periodId}/>
  }
  return <>{view==='home'&&await WeeklyWork(course,studentId)}
    {(own || exams.length>0 || activities.length>0) && <section className="grid gap-3 rounded-[20px] bg-[var(--share-card)] p-5">
    <div className="flex items-center justify-between"><h2 className="font-extrabold">{view==='lessons'?'주차별 자료와 과제':'수능반 수업'}</h2>{own?<Link href="/course/account" className="inline-flex min-h-11 shrink-0 items-center px-2 text-xs font-semibold text-[var(--share-blue-deep)]">내 계정</Link>:<Link href="/course" className="text-xs">학생 로그인</Link>}</div>
    {view==='lessons' && !activities.some(t=>t.kind!=='question') && <p className="text-sm">등록된 자료나 과제가 없어요.</p>}
    {(weeks??[]).map(week=>{
      const list=view==='lessons'?[]:exams.filter(e=>e.week_id===week.id && attempts.some(a=>a.exam_id===e.id))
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
              {own&&<><p>유형별 오답</p>{groupCourseTypes({items,result}).map(group =>
                <p key={group.id}>{group.name} · 오답 {group.numbers.length} / {group.total}</p>)}
              {result.wrong.map(q=><WrongItem key={q.number} exam={exam} question={q}/>)}</>}
            </div>:'결과 공개 대기'}
          </details>
        })}
        {tasks.map(t=>own&&t.url&&(t.kind==='material'||t.kind==='makeup')&&!t.staff_note&&!t.response
          ? <a key={t.id} href={t.url} target="_blank" rel="noreferrer" className="flex min-h-11 items-center justify-between gap-3 text-sm font-semibold"><span>{kinds[t.kind]} · {t.title}</span><span aria-hidden>↗</span></a>
          : <details key={t.id}><summary>{kinds[t.kind]} · {t.title} {t.student_id&&t.kind!=='makeup'&&' · '+states[t.state]}</summary>
          {own&&t.url&&<a className="underline" href={t.url} target="_blank" rel="noreferrer">{t.kind==='makeup'?'보강 영상 열기':'자료 열기'}</a>}
          {own&&t.kind!=='makeup'&&t.response&&<p>{t.response}</p>}{own&&t.staff_note&&<p>담당자 · {t.staff_note}</p>}
          {own&&t.kind==='homework'&&t.state!=='confirmed'&&<ActionForm fields={{...fields,op:'respond',activity:t.id,version:t.updated_at}} label="숙제 제출">
            {t.kind==='homework'&&<textarea name="response" aria-label="숙제 내용" required maxLength={3000} defaultValue={t.response||''}/>}
          </ActionForm>}
        </details>)}
      </div>})}
  </section>}</>
}
