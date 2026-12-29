import { ViewStatus } from '@/components/ui/view-status'
import {allowed,dueLabel,finalized} from '@/lib/week-policy'
import {onlineList} from '@/app/course/online/service'
import { classifyCourseItems } from '@/lib/course-taxonomy'
import { loadCourseTags } from '@/lib/course-taxonomy-server'
import { CourseExamRecords } from './course-exam-records'
import { WeekContent, LessonMaterials } from './course-records'
import { pendingMock, type MockRound } from '@/lib/mock-retries'
import { Card } from '@/app/share/[token]/share-components'
import { CourseTypeAnalysis, CourseWrongNote, WrongItem, groupCourseTypes } from './course-type-analysis'
import { startWordTask } from '@/app/course/start-word-task'
import { roundStatus, vocabMistakes, type SelfMark, type SourceItem, type QuizRound } from '@/lib/course-vocab-quiz'
import { cache } from 'react'
import Link from 'next/link'
import { isWeekInPeriod } from '@/lib/class-periods'
import { activeClasses, enrollmentStarts, studentAccount } from '@/lib/course-access'
import { gradeCourseAttempt, validCourseAnswers, type CourseItem } from '@/lib/course-exam'
import { createServiceClient } from '@/lib/supabase/service'
import { ActionForm } from './action-form'
import { summary } from '@/lib/homework-sheet'
import {
  CompletedExams, TaskLine, TaskLink, WeeklyCard, mockWorkRow,
  type WeeklyOverview, type WeeklySheet, type WorkRow,
} from './course-weekly-card'

export { TaskLine, WeeklyCard } from './course-weekly-card'

const states:Record<string,string>={open:'대기',submitted:'확인 대기',confirmed:'확인 완료',revise:'보완 요청'}
const kinds:Record<string,string>={makeup:'보강',question:'질문',material:'자료'}
const loadWeeks = cache(async (studentId: string, periodId?: string, parent=false) => {
  const [account,classes]=await Promise.all([parent?null:studentAccount(),activeClasses(studentId)])
  const own=!parent && account===studentId
  if(!classes.length)return null
  const db=createServiceClient()
  const [weekRows, periods, classRows] = await Promise.all([
    db.from('week').select('id,class_id,week_number,start_date,course_policy,vocab_list_public,course_tasks').in('class_id',classes).order('start_date',{ascending:false}),
    db.from('class_period').select('*').in('class_id',classes),
    db.from('class').select('id,class_type,teacher_id,learning_mode').in('id',classes),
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
  const studentHomeworkClasses=new Set(classRows.data.filter(row=>row.learning_mode==='csat').map(row=>row.id))
  return {weeks,weekIds,own,teachers,studentHomeworkClasses}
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
  const starts=await enrollmentStarts(studentId)
  const examWeeks=new Set(weeks.filter(w=>w.start_date >= (starts.get(w.class_id)??'9999-12-31')).map(w=>w.id))
  const prior=weekIds.filter(id=>!examWeeks.has(id))
  const permissions=prior.length?await db.from('course_week_extra').select('week_id,mock,vocab,material').eq('student_id',studentId).in('week_id',prior):{data:[],error:null}
  if(permissions.error)throw permissions.error
  const extra=new Map(permissions.data.map(x=>[x.week_id,x]))
  const submitted=new Set(attempts.data.map(a=>a.exam_id))
  const papers = exams.data.filter(exam => eligible.has(exam.id) && (examWeeks.has(exam.week_id)||extra.get(exam.week_id)?.mock||submitted.has(exam.id))).map(exam => {
    const teacher = teacherByWeek.get(exam.week_id)
    const items = classifyCourseItems(exam.items as CourseItem[], (teacher && tags.get(teacher)) || [])
    return {...exam, items,results_public:allowed(weeks.find(w=>w.id===exam.week_id)?.course_policy,'parent',exam.results_public)}
  })
  const courseWeeks = weeks.filter(w => papers.some(e => e.week_id === w.id)).map(w => w.id)
  return {today, own, weeks, examWeeks, courseWeeks,studentHomeworkClasses:scope.studentHomeworkClasses, exams:papers, activities:activities.data.filter(a=>a.kind!=='homework'&&(a.kind!=='material'||examWeeks.has(a.week_id)||extra.get(a.week_id)?.material)),extra, attempts:attempts.data, weekIds}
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
    if (!check||(!course.own&&!allowed(week.course_policy,'parent'))) return []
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
    return [{weekId:week.id,updated:check.updated_at,id:test.id,title:test.title,week:week.week_number,marks,rounds,showWords:!!week.vocab_list_public,mistakes,reviews}]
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
  const recorded=new Set(checks.data.map(row=>row.test_id))
  const online=await onlineList(tests.data.map(t=>t.id),studentId)
  const submitted=(id:string)=>['grading','submitted','failed','graded'].includes(online.get(id)??'')
  const availableTests=tests.data.filter(test=>online.get(test.id)!=='preparing'&&(course.examWeeks.has(test.week_id)||course.extra?.get(test.week_id)?.vocab||recorded.has(test.id)||submitted(test.id)))
  const studentHome = own && !all && !!sheets
  const guardianHome = !own && !!overview?.familySheets
  const activeSheets = studentHome ? sheets : guardianHome ? overview?.familySheets : undefined
  if (!availableTests.length && !course.courseWeeks.length && !activeSheets?.length && !(studentHome&&started.some(week=>course.studentHomeworkClasses.has(week.class_id)&&course.examWeeks.has(week.id)&&week.course_tasks?.length))) return null
  const tasks = started.flatMap(week => {
    const mocks = exams.filter(e=>e.week_id===week.id&&(!own||(finalized(week.course_policy)&&week.course_policy?.mock!=='off')||allowed(week.course_policy,'mock')||attempts.some(a=>a.exam_id===e.id))).slice(0,all?undefined:1).map((exam):WorkRow => {
      const attempt=attempts.find(a=>a.exam_id===exam.id)
      const rounds:MockRound[]|undefined=attempt?.retry_rounds
      const left=rounds&&(own||exam.results_public)?pendingMock(exam.items,attempt!.answers,rounds).length:0
      return mockWorkRow({
        exam, weekId:week.id, attempted:!!attempt, left, roundCount:rounds?.length ?? 0,
        grade:attempt && (own || exam.results_public) ? gradeCourseAttempt(exam.items,attempt.answers) : null,
        own, studentHome, overview:!!overview, href:'/course/task/omr/'+exam.id,
      })
    })
    const vocab = availableTests.filter(t=>t.week_id===week.id && (own?((finalized(week.course_policy)&&week.course_policy?.vocab!=='off')||allowed(week.course_policy,'vocab')||recorded.has(t.id)||submitted(t.id)):allowed(week.course_policy,'parent')) && t.vocab_test_item.length).slice(0,all?undefined:1).map((test):WorkRow => {
      const state=online.get(test.id)
      if(state&&own&&!recorded.has(test.id)){
        const waiting=submitted(test.id)
        const action=waiting?'제출 상태 확인':state==='draft'?'단어시험 이어 풀기':'단어시험 응시하기'
        return {id:test.id,week:week.id,pending:true,name:'단어시험',status:waiting?'review':state==='draft'?'open':'input',body:studentHome?<TaskLink href={'/course/task/vocab/'+test.id} task={{name:'온라인 단어시험',detail:test.title,note:waiting?state==='failed'?'채점 확인 필요':'제출 완료 · 채점 중':test.vocab_test_item.length+'문제'}}>{action}</TaskLink>:<>
          <TaskLine name="온라인 단어시험" detail={test.title} note={waiting?state==='failed'?'채점 확인 필요':'제출 완료 · 채점 중':test.vocab_test_item.length+'문제'}/>
          <TaskLink href={'/course/task/vocab/'+test.id}>{action}</TaskLink>
        </>}
      }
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
      const task=studentHome&&pending?{name:'단어시험',detail:test.title,note:marks?marks.filter(m=>!m.missed).length+' / '+marks.length+'개 · '+note:note}:undefined
      return {id:test.id,week:week.id,pending,follow:rounds.length>1||status==='retry',name:'단어시험',completedLabel:test.title,resultHref:state&&own?'/course/task/vocab/'+test.id:undefined,status:status==='passed'?'done':status,body:<>
        {!task&&<TaskLine name="단어시험" detail={test.title} indicator={studentHome ? !pending : undefined}
          value={marks ? marks.filter(m=>!m.missed).length+' / '+marks.length+'개' : undefined} note={note} warn={status==='retry'}/>}
        {state&&own&&check&&<Link prefetch={false} className="inline-flex min-h-12 items-center text-sm font-semibold text-[var(--share-blue-deep)]" href={'/course/task/vocab/'+test.id}>단어시험 결과 보기</Link>}
        {own && pending ? (start
          ? <ActionForm task={task} fields={{op:start,classId:week.class_id,weekId:week.id,testId:test.id,revision:String(check?.revision)}} submitAction={startWordTask}
              label={start==='vocabRetry'?(studentHome ? '단어 '+rounds.length+'차 재시험 시작' : rounds.length+'차 재시험 · 오답 '+wrong+'개 다시 풀기'):'첫 시험 결과 확인'}/>
          : <TaskLink task={task} href={'/course/task/vocab/'+test.id}>{label}</TaskLink>)
          : null}
      </>}
    })
    const sheet=activeSheets?.find(s=>s.week_id===week.id)
    const rows=[...mocks,...vocab]
    if(studentHome&&course.studentHomeworkClasses.has(week.class_id)&&course.examWeeks.has(week.id)&&week.course_tasks?.length){
      const submitted=!!sheet?.submitted
      const remaining=submitted?sheet.remaining.length:0
      rows.push({id:'sheet-'+week.id,week:week.id,name:'과제',remaining,pending:!submitted||remaining>0,status:remaining?'homework':submitted?'done':'input',body:
        submitted&&!remaining ? <TaskLine name="과제" indicator value={sheet.completed.length+'개 완료'} note="제출 완료"/> :
        <TaskLink task={{name:'과제',detail:submitted?sheet.completed.length+' / '+(sheet.completed.length+sheet.remaining.length)+' 완료':undefined,note:remaining?'제출됨 · 미완료 '+remaining+'개':'체크리스트 제출 전'}} href={'/course/task/homework/'+week.id}>{submitted?'남은 과제 체크하기':'과제 체크하기'}</TaskLink>
      })
    }else if (sheet && (sheet.submitted || current.has(week.id) || guardianHome)) {
      const {done,total,complete,status}=summary(sheet)
      const remaining=sheet.remaining.length
      const showItems = sheet.submitted && remaining>0
      const direct = !!overview && remaining === 1
      rows.push({id:'sheet-'+week.id,week:week.id,name:'숙제',remaining,pending:!complete,
        homeworkProgress:complete&&total?done+' / '+total+' 완료':undefined,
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
    if(own)for(const row of rows){
      if(row.name==='숙제'||(!row.pending&&!row.review?.left)||row.status==='review'||row.status==='missing')continue
      if(finalized(week.course_policy)){
        row.status='ended'
        row.pending=false
        row.body=<TaskLine name={row.name} note="최종 종료 · 제출 불가"/>
        row.review=undefined
        continue
      }
      const label=dueLabel(week.course_policy,row.follow||row.status==='homework'||!!row.review)
      if(row.review)row.review.due=label
      else if(label)row.body=<div className="grid gap-1">{row.body}<p className="text-sm text-muted-foreground">{label}</p></div>
    }
    return rows
  })
  const thisWeek = tasks.filter(t=>current.has(t.week) && (!all || !own || t.pending || t.status==='ended'))
  const past = tasks.filter(row => {
    if (current.has(row.week)) return false
    if (guardianHome && thisWeek.length) return row.status === 'homework' && !!row.remaining
    return !own || row.pending
  })
  const extra=!all&&started.some(w=>exams.filter(e=>e.week_id===w.id).length>1||availableTests.filter(t=>t.week_id===w.id&&t.vocab_test_item.length).length>1)
  const results=own&&all?availableTests.filter(t=>online.get(t.id)==='graded'):[]
  const history=results.length?<details className="rounded-[20px] border px-4">
    <summary className="min-h-12 cursor-pointer py-3 text-sm font-semibold">온라인 단어시험 결과 · {results.length}회</summary>
    {results.map(t=><Link className="flex min-h-12 items-center justify-between gap-3 border-t text-sm" key={t.id} href={'/course/task/vocab/'+t.id} prefetch={false}>
      <span>{started.find(w=>w.id===t.week_id)?.week_number}주차 · {t.title}</span><span className="shrink-0 font-semibold text-[var(--share-blue-deep)]">결과 보기</span>
    </Link>)}
  </details>:null
  if (!thisWeek.length && !past.length) {
    if(history)return history
    const currentTasks=tasks.filter(t=>current.has(t.week))
    return all&&own&&currentTasks.length>0&&currentTasks.every(t=>t.status==='done')
      ? <CompletedExams/>:null
  }
  return <><WeeklyCard {...{thisWeek,past,started,own,all,overview,studentHome,guardianHome,extra}}/>{history}</>
})

type View = 'allTasks' | 'lessons' | 'tasks' | 'home' | 'score' | 'analysis' | 'wrongnote'
export async function CourseSummary({ studentId, periodId, parent=false, view = 'home',sheets,overview }: { overview?: WeeklyOverview; sheets?:WeeklySheet[]; parent?:boolean; studentId: string; periodId?: string; view?: View }) {
  const course = await loadCourse(studentId, periodId,parent)
  if (!course) return view==='tasks'?<Card title={parent?'이번 주 시험':'이번 주 할 일'}><ViewStatus className="text-sm">선택한 기간에 등록된 수업이 없어요.</ViewStatus></Card>:null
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
    if (!results.length) return <ViewStatus>아직 확인할 수 있는 모의고사 결과가 없어요.</ViewStatus>
    if (view === 'wrongnote' && !own) return null
    const chronological = [...results].reverse().sort((a, b) => a.date.localeCompare(b.date))
    if (view === 'score') return <CourseExamRecords chronological={chronological} weeks={weeks} own={own}/>
    if (view === 'analysis') return <CourseTypeAnalysis results={chronological} parent={!own}/>
    return <CourseWrongNote results={[...chronological].reverse()} periodId={periodId}/>
  }
  return <>{view==='home'&&await WeeklyWork(course,studentId)}
    {(own || exams.length>0 || activities.length>0) && <section className="grid gap-3 rounded-panel bg-[var(--share-card)] p-5">
    <div className="flex items-center justify-between"><h2 className="font-extrabold">{view==='lessons'?'주차별 수업 자료':'내 수업'}</h2>{view!=='lessons'&&(own?<Link href="/course/account" className="inline-flex min-h-11 shrink-0 items-center px-2 text-xs font-semibold text-[var(--share-blue-deep)]">내 계정</Link>:<Link href="/course" className="text-xs">학생 로그인</Link>)}</div>
    <LessonMaterials>
    {view==='lessons' && !activities.some(t=>t.kind!=='question') && <ViewStatus className="text-sm">등록된 수업 자료가 없어요.</ViewStatus>}
    {(weeks??[]).map(week=>{
      const list=view==='lessons'?[]:exams.filter(e=>e.week_id===week.id && attempts.some(a=>a.exam_id===e.id))
      const tasks=activities.filter(t=>t.week_id===week.id&&t.kind!=='question')
      if(!list.length&&!tasks.length)return null
      return <WeekContent key={week.id} id={week.id}><div className="grid gap-2 text-[13px] text-[var(--share-body2)] [&>a]:rounded-xl [&>a]:bg-[var(--share-box-on-card)] [&>a]:p-3 [&>a]:text-[var(--share-blue-deep)] [&>details]:rounded-xl [&>details]:bg-[var(--share-box-on-card)] [&>details]:px-3 [&_summary]:min-h-12 [&_summary]:cursor-pointer [&_summary]:content-center"><b>{week.week_number}주차</b>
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
        </details>)}
      </div></WeekContent>})}
    </LessonMaterials>
  </section>}</>
}
