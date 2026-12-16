import { createServiceClient } from '@/lib/supabase/service'
import { classifyCourseItems } from '@/lib/course-taxonomy'
import { loadClassTags } from '@/lib/course-taxonomy-server'
import { courseItemTag, gradeCourseAttempt, type CourseItem } from '@/lib/course-exam'
import {RetryPanel} from './retry-panel'
import {mockRetryProgress,pendingMock} from '@/lib/mock-retries'
import { PackageUpload } from './package-upload'
import { ExamKeyForm, MissingExamTypes } from './exam-key-form'
import { ActionForm } from './action-form'
import { WeekStudentTable } from './week-student-table'
import { RefreshStatus } from './refresh-status'

/** Call only after verifying the staff member's class and the week's ownership. */
export async function WeekMockExams({classId,weekId,teacher,date,resultsOnly=false}:{classId:string;weekId:string;teacher:boolean;date?:string|null;resultsOnly?:boolean}) {
  const db = createServiceClient()
  const [exams,tags] = await Promise.all([
    db.from('course_exam').select('id,title,items,results_public').eq('week_id',weekId).order('created_at',{ascending:false}),
    teacher || resultsOnly ? loadClassTags(classId) : [],
  ])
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
  return <section id="mock-exams" className="grid gap-5 rounded-[20px] bg-card p-4 sm:p-6 text-card-foreground">
    <header className="flex items-start justify-between gap-3"><div><h2 className="text-lg font-bold">주차 모의고사</h2>
      <p className="text-sm text-muted-foreground">하프 12문항 · 풀 45문항</p></div><RefreshStatus/></header>
    {teacher && <details open={!exams.data.length} className="rounded-xl border px-4"><summary className="min-h-11 cursor-pointer content-center text-sm font-semibold">모의고사 등록</summary><div className="grid gap-3 pb-4"><PackageUpload key={weekId} classId={classId} weekId={weekId}/>
      <ExamKeyForm key={'key-'+weekId} classId={classId} weekId={weekId} tags={tags}/></div></details>}
    <h3 className="font-semibold">학생별 제출 · 채점 결과</h3>
    {!exams.data.length && <p className="text-sm text-muted-foreground">이 주차에 등록된 모의고사가 없습니다.</p>}
    {exams.data.map(exam=>{
      const keys=exam.items as CourseItem[]
      const missing = tags.length ? keys.flatMap((item,index)=>
        courseItemTag(item,tags,keys.length,index) ? [] : [{index,type:item.type}]) : []
      const submitted=new Map(attempts.data.filter(a=>a.exam_id===exam.id).map(a=>[a.student_id,a]))
      const students=new Map(roster.data.filter(r=>r.exam_id===exam.id).map(r=>[r.student_id,(r.student as unknown as {name:string}).name]))
      return <article key={exam.id} className="grid gap-2"><div><h4 className="font-bold">{exam.title}</h4>
        <p className="text-sm text-muted-foreground">{keys.length===45?'풀':'하프'} · {keys.length}문항 · 제출 {submitted.size}명 · 미제출 {students.size-submitted.size}명</p></div>
        {teacher && missing.length>0 && <MissingExamTypes classId={classId} weekId={weekId} exam={exam.id} tags={tags} missing={missing}/>}
        {teacher&&<RetryPanel classId={classId} weekId={weekId} title={exam.title} kind="mock" rows={[...students].flatMap(([id,name])=>{
          const attempt=submitted.get(id)
          const wrong=attempt?pendingMock(keys,attempt.answers,attempt.retry_rounds??[]).length:0
          return wrong?[{id,name,wrong}]:[]
        })}/>}
        <div className="overflow-x-auto rounded-xl border"><table className="w-full whitespace-nowrap text-left text-sm">
          <caption className="sr-only">{exam.title} 학생별 채점 현황</caption>
          <thead className="bg-muted"><tr>{['학생','OMR','제출 시각','채점 · 재시험','최초 점수','정답 수'].map(h=><th key={h} scope="col" className="px-3 py-2">{h}</th>)}</tr></thead>
          <tbody>{Array.from(students).sort((a,b)=>a[1].localeCompare(b[1],'ko')).map(([id,name])=>{
            const a=submitted.get(id)
            const result=a && gradeCourseAttempt(keys,a.answers)
            const retry=result && mockRetryProgress(result.wrong,a.retry_rounds)
            return <tr key={id} className="border-t [&>td]:px-3 [&>td]:py-2"><th scope="row" className="px-3 py-2">{name}</th><td>{a?'제출':'미제출'}</td>
              <td>{a?new Date(a.submitted_at).toLocaleString('ko-KR',{timeZone:'Asia/Seoul',month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'}):'—'}</td>
              <td>{retry ? retry.label+(retry.remaining.length?' · 오답 '+retry.remaining.length+'개':'') : result?'자동채점 완료':'대기'}</td><td>{result?result.score+' / '+result.total+'점':'—'}</td><td>{result?result.correct+' / '+keys.length:'—'}</td></tr>
          })}</tbody></table></div>
        {!students.size && <p>이 회차에 배정된 응시 대상이 없습니다.</p>}
        {teacher && (exam.results_public?<p className="text-sm">학부모 결과 공개됨</p>:<ActionForm fields={{op:'publish',classId,weekId,exam:exam.id}} label="학부모에 결과 공개"/>)}
      </article>
    })}
  </section>
}
