import {inputMode} from '@/lib/week-policy'
import { DataTable } from '@/components/ui/interaction'
import {AdminTour} from '@/components/course/admin-tour'
import styles from './week-layout.module.css'
import { WeekFiles } from './week-files'
import { ExamSources } from './exam-sources'
import { Policy, Correction, OmrSheet } from './weekly-controls'
import { createServiceClient } from '@/lib/supabase/service'
import { classifyCourseItems } from '@/lib/course-taxonomy'
import { loadClassTags } from '@/lib/course-taxonomy-server'
import { courseItemTag, gradeCourseAttempt, type CourseItem } from '@/lib/course-exam'
import {mockRetryProgress} from '@/lib/mock-retries'
import { PackageUpload } from './package-upload'
import { ExamKeyForm, MissingExamTypes } from './exam-key-form'

import { WeekStudentTable } from './week-student-table'
import { RefreshStatus } from './refresh-status'

/** Call only after verifying the staff member's class and the week's ownership. */
export async function WeekMockExams({classId,weekId,teacher,date,resultsOnly=false}:{classId:string;weekId:string;teacher:boolean;date?:string|null;resultsOnly?:boolean}) {
  const db = createServiceClient()
  const [exams,tags,settings] = await Promise.all([

    db.from('course_exam').select('id,title,items,results_public').eq('week_id',weekId).order('created_at',{ascending:false}),
    teacher || resultsOnly ? loadClassTags(classId) : [],
    teacher&&!resultsOnly ? db.from('week').select('start_date,course_policy').eq('id',weekId).eq('class_id',classId).single() : null,
  ])
  if(settings?.error)throw settings.error
  const policy=settings?.data?.course_policy
  const start=settings?.data?.start_date
  const now=new Date()
  const started=start&&new Date(start+'T00:00:00+09:00')<=now
  const mode=inputMode(policy??null,'mock',now.getTime())
  const state=!start?'수업일 미정':mode==='off'?'미실시':mode==='ended'?'입력 마감':mode==='closed'?'입력 전':
    mode?.includes('T')&&Date.parse(mode)>now.getTime()?mode.slice(0,10)+' '+mode.slice(11,16)+' 예약':
    !started?start+'부터 입력 가능':'입력 가능'
  if(exams.error) throw exams.error
  const examIds=exams.data.map(exam=>exam.id)
  const [roster,attempts]=examIds.length ? await Promise.all([
    db.from('course_exam_recipient').select('exam_id,student_id,student!inner(name)').in('exam_id',examIds),
    db.from('course_attempt').select('exam_id,student_id,answers,retry_rounds,submitted_at').in('exam_id',examIds),
  ]) : [{data:[],error:null},{data:[],error:null}]
  if(roster.error || attempts.error) throw roster.error || attempts.error
  if (resultsOnly) return <WeekStudentTable classId={classId} weekId={weekId} date={date??null}
    exams={exams.data.map(exam=>({...exam,items:classifyCourseItems(exam.items as CourseItem[],tags)}))}
    recipients={roster.data} attempts={attempts.data}/>
  if (!teacher&&!exams.data.length) return <p className="py-4 text-sm text-muted-foreground">이번 주에 배정된 모의고사가 없습니다.</p>
  return <section id="mock-exams" className="grid min-w-0 grid-cols-1 gap-5 rounded-panel bg-card p-4 sm:p-6 text-card-foreground">
    {teacher&&settings?.data&&<div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-muted px-3 py-2">
      <AdminTour page="mock"/>
      <span data-admin-tour="policy" className="text-sm font-medium">{exams.data.length?'학생 답안':'등록 후 답안'} · {state}</span>
      <Policy scope={{classId,weekId}} value={policy??null} date={start} now={now.getTime()} legacyMock={exams.data.map(e=>!!e.results_public)}/>
    </div>}
    {teacher?(
      <ExamSources classId={classId} weekId={weekId} count={exams.data.length} empty={!exams.data.length} library={process.env.COURSE_LIBRARY_INSTALLED==='true' && process.env.COURSE_MATERIALS_ENABLED==='true'}>
        <PackageUpload key={weekId} classId={classId} weekId={weekId}/>
        <ExamKeyForm key={'key-'+weekId} classId={classId} weekId={weekId} tags={tags}/>
      </ExamSources>
    ):<div className="flex flex-wrap items-center justify-between gap-2">
      <h2 className="text-[15px] font-bold">이번 주 모의고사 <span className="ml-1 text-sm font-medium text-muted-foreground">{exams.data.length}회</span></h2>
      <RefreshStatus/>
    </div>}
    {teacher&&<section className="grid gap-2 border-t pt-4">
      <h3 className="font-semibold">학생용 PDF <span className="text-sm font-normal text-muted-foreground">선택</span></h3>
      <WeekFiles classId={classId} weekId={weekId} exam/>
    </section>}
    {exams.data.length>0&&<h3 data-admin-tour="submitted" className="text-xl font-bold tracking-tight">학생별 제출 · 채점 결과</h3>}
    {exams.data.map(exam=>{
      const keys=exam.items as CourseItem[]
      const missing = tags.length ? keys.flatMap((item,index)=>
        courseItemTag(item,tags,keys.length,index) ? [] : [{index,type:item.type}]) : []
      const submitted=new Map(attempts.data.filter(a=>a.exam_id===exam.id).map(a=>[a.student_id,a]))
      const students=new Map(roster.data.filter(r=>r.exam_id===exam.id).map(r=>[r.student_id,(r.student as unknown as {name:string}).name]))
      return <article key={exam.id} className="grid min-w-0 grid-cols-1 gap-4 border-t border-[var(--share-line)] pt-5"><div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1"><h3 className="text-base font-bold">{exam.title}</h3>
        <p className="text-sm text-muted-foreground">{keys.length===45?'풀':'하프'} · {keys.length}문항 · 제출 {submitted.size}명 · 미제출 {students.size-submitted.size}명</p>{teacher&&<OmrSheet size={keys.length}/>}</div>
        {teacher && missing.length>0 && <MissingExamTypes classId={classId} weekId={weekId} exam={exam.id} tags={tags} missing={missing}/>}
        <div className="overflow-x-auto"><DataTable className={styles.results}>
          <caption className="sr-only">{exam.title} 학생별 채점 현황</caption>
          <thead><tr>{['학생','OMR','제출 시각','오답 복습률','최초 점수','정답 수'].map(h=><th key={h} scope="col" className="px-3 py-2">{h}</th>)}</tr></thead>
          <tbody>{Array.from(students).sort((a,b)=>a[1].localeCompare(b[1],'ko')).map(([id,name])=>{
            const a=submitted.get(id)
            const result=a && gradeCourseAttempt(keys,a.answers)
            const retry=result && mockRetryProgress(result.wrong,a.retry_rounds)
            return <tr key={id} className="border-t border-[var(--share-line)] hover:bg-muted/50 [&>td]:px-3 [&>td]:py-3"><th scope="row" className="px-3 py-2">{name}</th><td data-label="답안">{a?'제출':'미제출'}</td>
              <td data-label="제출 시각">{a?new Date(a.submitted_at).toLocaleString('ko-KR',{timeZone:'Asia/Seoul',month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'}):'—'}</td>
              <td data-admin-tour="review" data-label="오답 복습률">{retry ? retry.label : result?'오답 없음':'대기'}</td><td data-label="최초 점수" className="font-bold text-[var(--share-blue-deep)]">{result?result.score+' / '+result.total+'점':'—'}</td><td data-label="정답 수">{result?result.correct+' / '+keys.length:'—'}</td></tr>
          })}</tbody></DataTable></div>
        {!students.size && <p>이 회차에 배정된 응시 대상이 없습니다.</p>}
        {teacher&&<Correction scope={{classId,weekId}} exam={exam.id} items={keys} tags={tags} rows={Array.from(submitted,([id,a])=>({name:students.get(id)??'학생',answers:a.answers}))}/>}
      </article>
    })}
  </section>
}
