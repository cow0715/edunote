import { checklistStatus } from './checklist-status'
import { firstUpcomingLessons } from '@/lib/course-week-access'
import { ActionControl } from '@/components/ui/interaction'
import { StudentClinic } from './student-clinic'
import { enrollmentStarts, hashToken, studentAccount } from '@/lib/course-access'
import {LearningLink} from './learning-link'
import {readNotice} from '@/lib/notice-links'

import { cookies } from 'next/headers'
import { parentCookie } from '@/lib/parent-session'
import { summary } from '@/lib/homework-sheet'
import { loadReport } from '@/app/api/share/[token]/report'
import type { ShareData } from '@/app/share/[token]/share-types'
import { Suspense } from 'react'
import ShareClient from '@/app/share/[token]/share-client'
import { Card } from '@/app/share/[token]/share-components'
import { HomeworkRecords } from './homework-records'
import { examState } from './learning-status'
import { weeklyModel, CourseSummary, courseExamOverview, courseVocabHistory, loadCourse } from './course-summary'
import { createServiceClient } from '@/lib/supabase/service'
import { VocabHistory, vocabProgress } from './vocab-history'
import { courseReportMetrics } from './course-report-metrics'

async function EarlierHomework({id,visible,preview}:{preview:boolean;id:string;visible:string[]}) {
  if(!preview&&await studentAccount()!==id)return null
  const starts=await enrollmentStarts(id)
  if(!starts.size)return null
  const today=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Seoul'}).format(new Date())
  const {data,error}=await createServiceClient().from('week')
    .select('id,class_id,start_date,week_number,class!inner(name,learning_mode),course_homework_sheet!inner(remaining)')
    .in('class_id',[...starts.keys()]).eq('class.learning_mode','csat').lte('start_date',today)
    .not('course_tasks','is',null).eq('course_homework_sheet.student_id',id)
    .eq('course_homework_sheet.submitted',true).order('start_date',{ascending:false})
  if(error)throw error
  const pending=data.filter(w=>!visible.includes(w.id)&&w.start_date>=(starts.get(w.class_id)??'9999-12-31')&&w.course_homework_sheet[0]?.remaining.length)
  if(!pending.length)return null
  return <Card title="다른 수업 기간에 남은 숙제">{pending.map(w=>
    <LearningLink key={w.id} className="flex min-h-12 items-center justify-between gap-2 text-sm" href={'/course/task/homework/'+w.id}>
      <span>{(w.class as unknown as {name:string}).name} · {w.week_number}주차</span>
      <b className="shrink-0 text-[var(--share-blue-deep)]">{w.course_homework_sheet[0].remaining.length}개 체크하기</b>
    </LearningLink>)}</Card>
}

export async function LearningPortal({id,token,periodId,audience,notice,cleanUrls,startTab,switchChild,previewReport}:{
  previewReport?:ShareData;switchChild?:React.ReactNode;cleanUrls?:boolean;startTab?:string
  notice?:string;id:string|null; token:string; periodId?:string; audience:'student'|'parent'
}) {
  const parent=audience==='parent'
  const preview=!!previewReport
  const guardianSession=parent&&!preview?(await cookies()).get(parentCookie)?.value:undefined
  const authenticatedParent=parent&&!!guardianSession
  const courseRequest=id?loadCourse(id,periodId,parent,preview):Promise.resolve(null)
  const homeworkRequest=courseRequest.then(async course=>{
    if (!course?.weekIds.length || !id) return {data:[],error:null}
    return await createServiceClient().from('course_homework_sheet')
      .select('week_id,submitted,completed,remaining,checks,revision,course_homework_notice(stage,revision,items)').eq('student_id',id).in('week_id',course.weekIds)
  })
  const [report,course,overview,history,sheets,metrics]=await Promise.all([
    previewReport??(id?loadReport(token,periodId??null).then(async response=>response.ok?await response.json() as ShareData:undefined):undefined),
    courseRequest,
    id?courseExamOverview(id,periodId,parent,preview):undefined,
    id?courseVocabHistory(id,periodId,parent,preview):[],
    homeworkRequest,
    id?courseReportMetrics(id,periodId,parent,preview):[],
  ])
  const upcoming=course?firstUpcomingLessons(course.weeks,course.today):new Set<string>()
  const student=!parent && !!course?.own
  if (sheets.error && !['42P01','PGRST205'].includes(sheets.error.code)) throw sheets.error
  const homework=(sheets.data??[]).map(row=>{
    const week=course?.weeks.find(w=>w.id===row.week_id)
    return {...row,week,selfCheck:!!(week?.course_tasks?.length&&course?.studentHomeworkClasses.has(week.class_id))}
  })
    .sort((a,b)=>(b.week?.start_date??'').localeCompare(a.week?.start_date??''))
  const destination=readNotice(notice)
  const homeworkLink=['homework','check','again'].includes(destination?.kind??'')
  if(homeworkLink&&destination?.target)homework.sort((a,b)=>Number(b.week_id===destination.target)-Number(a.week_id===destination.target))
  const videos=destination?.kind==='makeup'?course?.activities.filter(t=>t.kind==='makeup'&&(!destination.target||destination.target===t.id)&&t.url&&/^https:\/\//i.test(t.url))??[]:[]
  const video=destination?.kind==='makeup'&&<Card title="보강 영상">{videos.length?videos.map(t=><a key={t.id} className="block py-3 font-semibold text-primary" href={t.url!} target="_blank" rel="noreferrer">{t.title} · 영상 열기 ↗</a>):<p>공개된 보강 영상이 없어요.</p>}</Card>
  const recorded=homework.filter(row=>!row.selfCheck||row.submitted)
  const completed=recorded.filter(row=>summary(row).complete).length
  // The workbook receives only public word IDs and review status, never test answers.
  const reviewByWord: Record<string,boolean> = {}
  for (const entry of history) for (const item of entry.reviews ?? []) {
    if (item.wordId) reviewByWord[item.wordId] = item.completed && reviewByWord[item.wordId] !== false
  }
  const progress=new Map(history.map(entry=>[entry.id,vocabProgress(entry)]))
  const status=Array.from(progress.values(),result=>result.status)
  const reportMetrics=metrics.map(row=>{
    const result=row.vocab?.recordId ? progress.get(row.vocab.recordId) : undefined
    return result ? {...row,vocabResult:[result.label,result.score].filter(Boolean).join(' · ')} : row
  })
  const guardianWork = parent && id && course ? await weeklyModel(course,id,false,undefined,{
    attendance:report?.attendance ?? [], familySheets:homework
  }) : null
  const props={studentId:id??'',periodId,parent,preview}
  const questions=student?course?.activities.filter(item=>item.kind==='question')??[]:[]
  const work=recorded.length>0&&<HomeworkRecords homework={recorded} student={student} questions={questions} completed={completed}/>
  const compactHomework=!course?.weeks.some(w=>w.id===destination?.target&&w.course_tasks?.length&&course.studentHomeworkClasses.has(w.class_id))&&<Card title="숙제 확인">
    <p className="text-sm text-[var(--share-muted)]">조교가 숙제지를 확인하면 여기에 표시돼요.</p>
  </Card>
  return <Suspense fallback={null}>
    <ShareClient key={notice??'portal'} report={report} params={Promise.resolve({token})} audience={audience}
      rates={{homework:recorded.length?Math.round(completed/recorded.length*100):null,
        vocab:status.length?Math.round(status.filter(s=>s==='passed').length/status.length*100):null}}
      canSubmit={student&&!preview} courseExam={overview}
      courseVocab={student&&history.length?{reviewByWord,count:history.reduce((n,h)=>n+h.mistakes.length,0),panel:<VocabHistory entries={history} notes/>}:undefined}
      portalHome={id?{
        metrics:reportMetrics,cleanUrls,startTab,switchChild,authenticatedParent,
        weeks:course?.weeks.filter(w=>w.start_date<=course.today || upcoming.has(w.id) || course.activities.some(t=>t.week_id===w.id&&t.kind!=='question') || metrics.some(row=>row.weekId===w.id)).map(w=>({
          examStates:guardianWork?.tasks.filter(row=>row.week===w.id).flatMap(row=>{
            const status=examState(row)
            return status ? [row.name+' · '+status] : []
          }),
          value:w.id,label:w.week_number+'주차 · '+w.start_date,
          date:w.start_date,upcoming:w.start_date>course.today,
          status:report?.attendance.find(a=>a.class_id===w.class_id&&a.date===w.start_date)?.status,
          checklist:w.start_date<=course.today&&w.course_tasks?.length&&course.studentHomeworkClasses.has(w.class_id)
            ? checklistStatus(w.course_tasks.length,homework.find(row=>row.week_id===w.id)) : undefined,
          resources:course.activities.some(t=>t.week_id===w.id&&t.kind!=='question')
        })).sort((a,b)=>Number(a.upcoming)-Number(b.upcoming)||(a.upcoming?1:-1)*a.date.localeCompare(b.date)),
        clinic:student&&!periodId?<StudentClinic/>:null,
        pendingExams:student?<CourseSummary {...props} view="allTasks"/>:null,
        focusWeek:homeworkLink?destination?.target:videos[0]?.week_id??metrics.find(row=>destination?.target&&(row.mock?.recordId===destination.target||row.vocab?.recordId===destination.target))?.weekId,
        readerKey:hashToken(JSON.stringify(['board',audience,id,guardianSession])),
        allowAuto:!preview&&!notice&&!periodId,
        secondary:student&&id&&!periodId?<EarlierHomework preview={preview} id={id} visible={course?.weekIds??[]}/>:null,
        footer:<>
          {authenticatedParent&&!cleanUrls&&<form action={async()=>{
            'use server'
            const jar=await cookies()
            const session=jar.get(parentCookie)?.value
            if(session){
              await createServiceClient().from('course_guardian_session').delete().eq('token_hash',hashToken(session))
            }
            jar.delete(parentCookie)
            jar.delete('edunote_report_choice')
          }} className="text-center md:col-span-2"><ActionControl className="min-h-11 text-sm text-[var(--share-muted)]">이 기기에서 보호자 인증 해제</ActionControl></form>}
        </>,
      }:undefined}
      coursePanels={id?{
        home:<>
          {guardianWork?.panel ?? <CourseSummary {...props} view="tasks" sheets={student?homework:undefined}
            overview={{attendance:report?.attendance ?? [], familySheets:parent?homework:undefined}}/>}
        </>,
        lessons:student?<>{video}{work||homeworkLink&&compactHomework}<CourseSummary {...props} view="lessons"/></>:null,
        score:<>{parent&&video}{parent&&homeworkLink&&(work||compactHomework)}<CourseSummary {...props} view="score"/><VocabHistory entries={history}/>{parent&&!homeworkLink&&work}</>,
        analysis:<CourseSummary {...props} view="analysis"/>,
        wrongnote:student?<CourseSummary {...props} view="wrongnote"/>:null
      }:undefined}/>
  </Suspense>
}
