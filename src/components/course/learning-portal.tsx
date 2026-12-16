import { hashToken } from '@/lib/course-access'
import {readNotice} from '@/lib/notice-links'
import { StudentInstallButton } from './student-install'
import { cookies } from 'next/headers'
import { parentCookie } from '@/lib/parent-session'
import { stages, summary, missingPaper, type Sheet } from '@/lib/homework-sheet'
import { loadReport } from '@/app/api/share/[token]/report'
import type { ShareData } from '@/app/share/[token]/share-types'
import { Suspense } from 'react'
import Link from 'next/link'
import ShareClient from '@/app/share/[token]/share-client'
import { Card } from '@/app/share/[token]/share-components'
import { CourseRecords } from './course-records'
import { CourseSummary, courseExamOverview, courseVocabHistory, loadCourse } from './course-summary'
import { roundStatus } from '@/lib/course-vocab-quiz'
import { createServiceClient } from '@/lib/supabase/service'
import { VocabHistory } from './vocab-history'
import { courseReportMetrics } from './course-report-metrics'

export async function LearningPortal({id,token,periodId,audience,notice}:{
  notice?:string;id:string|null; token:string; periodId?:string; audience:'student'|'parent'
}) {
  const parent=audience==='parent'
  const guardianSession=parent?(await cookies()).get(parentCookie)?.value:undefined
  const authenticatedParent=parent&&!!guardianSession
  const courseRequest=id?loadCourse(id,periodId,parent):Promise.resolve(null)
  const homeworkRequest=courseRequest.then(async course=>{
    if (!course || !id) return {data:[],error:null}
    return await createServiceClient().from('course_homework_sheet')
      .select('week_id,submitted,completed,remaining,checks,revision,course_homework_notice(stage,revision,items)').eq('student_id',id).in('week_id',course.weekIds)
  })
  const [report,course,overview,history,sheets,metrics]=await Promise.all([
    id?loadReport(token,periodId??null).then(async response=>response.ok?await response.json() as ShareData:undefined):undefined,
    courseRequest,
    id?courseExamOverview(id,periodId,parent):undefined,
    id?courseVocabHistory(id,periodId,parent):[],
    homeworkRequest,
    id?courseReportMetrics(id,periodId,parent):[],
  ])
  const student=!parent && !!course?.own
  if (sheets.error && !['42P01','PGRST205'].includes(sheets.error.code)) throw sheets.error
  const homework=(sheets.data??[]).map(row=>({...row,week:course?.weeks.find(w=>w.id===row.week_id)}))
    .sort((a,b)=>(b.week?.start_date??'').localeCompare(a.week?.start_date??''))
  const destination=readNotice(notice)
  const homeworkLink=['homework','check','again'].includes(destination?.kind??'')
  if(homeworkLink&&destination?.target)homework.sort((a,b)=>Number(b.week_id===destination.target)-Number(a.week_id===destination.target))
  const videos=destination?.kind==='makeup'?course?.activities.filter(t=>t.kind==='makeup'&&(!destination.target||destination.target===t.id)&&t.url&&/^https:\/\//i.test(t.url))??[]:[]
  const video=destination?.kind==='makeup'&&<Card title="보강 영상">{videos.length?videos.map(t=><a key={t.id} className="block py-3 font-semibold text-primary" href={t.url!} target="_blank" rel="noreferrer">{t.title} · 영상 열기 ↗</a>):<p>공개된 보강 영상이 없어요.</p>}</Card>
  const completed=homework.filter(row=>summary(row).complete).length
  // The workbook receives only public word IDs and review status, never test answers.
  const reviewByWord: Record<string,boolean> = {}
  for (const entry of history) for (const item of entry.reviews ?? []) {
    if (item.wordId) reviewByWord[item.wordId] = item.completed && reviewByWord[item.wordId] !== false
  }
  const status=history.map(entry=>{
    const last=entry.rounds.at(-1)
    return last?roundStatus(last,entry.rounds.length-1):entry.marks.some(m=>m.missed)?'retry':'passed'
  })
  const tasks=course?.activities.filter(item=>item.kind==='homework'&&item.state!=='confirmed')??[]
  const props={studentId:id??'',periodId,parent}
  const questions=student?course?.activities.filter(item=>item.kind==='question')??[]:[]
  const work=homework.length>0&&<Card>
    <CourseRecords title={'숙제 · '+completed+'/'+homework.length+'주 완료'} entries={homework.map((row:Sheet & {week_id:string;week?:{week_number:number;class_id:string}})=>{
      const {status,complete,stage,done,total,madeUp,notices}=summary(row)
      const count=questions.filter(q=>q.week_id===row.week_id).length
      return {id:'homework-'+row.week_id,label:(row.week?.week_number??'해당')+'주차 · '+status,
        content:<div id={'homework-'+row.week_id} tabIndex={-1} className="grid scroll-mt-4 gap-2 border-b border-[var(--share-line)] py-3 text-sm last:border-0">
        <div className="flex flex-wrap justify-between gap-2">
          <b>{homework.length===1&&row.week?.week_number+'주차 · '}{status}</b>
          <span className="text-[var(--share-muted)]">{row.submitted?stages[stage]:'접수 마감'}{total>0&&' · '+done+'/'+total+' 완료'}</span>
        </div>
        {!!row.remaining.length&&<div className="rounded-xl bg-[var(--share-box)] p-3">
          <b>{student?'보완할 숙제':'남은 숙제'}</b>
          {row.remaining.map(item=><p key={item} className="mt-1 break-words">{item}</p>)}
          {student&&<p className="mt-2 text-xs">보완한 뒤 조교에게 확인받으세요.</p>}
        </div>}
        {!!madeUp.length&&<p className="break-words text-[var(--share-blue-deep)]">보완 완료 · {madeUp.join(', ')}</p>}
        {row.submitted&&!!notices.length&&<details>
          <summary className="min-h-11 cursor-pointer py-2 text-[var(--share-muted)]">확인 이력</summary>
          {notices.map(n=><p className="break-words py-1" key={n.revision}>{stages[n.stage]} · {n.items.includes(missingPaper)?missingPaper:'미완료 '+n.items.join(', ')}</p>)}
          {complete&&<p>{stages[stage]} · 모두 완료</p>}
        </details>}
        {count>0&&<Link className="py-2 font-semibold text-[var(--share-blue)]" href={'/course/questions?classId='+row.week?.class_id+'&weekId='+row.week_id}>이 주차 질문과 답변 보기 ({count})</Link>}
      </div>}
    })}/>
  </Card>
  const compactHomework=<Card title="숙제 확인">
    <p className="text-sm text-[var(--share-muted)]">조교가 숙제지를 확인하면 여기에 표시돼요.</p>
  </Card>
  return <Suspense fallback={null}>
    <ShareClient key={notice??'portal'} report={report} params={Promise.resolve({token})} audience={audience}
      rates={{homework:homework.length?Math.round(completed/homework.length*100):null,
        vocab:status.length?Math.round(status.filter(s=>s==='passed').length/status.length*100):null}}
      canSubmit={student} courseExam={overview}
      courseVocab={student&&history.length?{reviewByWord,count:history.reduce((n,h)=>n+h.mistakes.length,0),panel:<VocabHistory entries={history} notes/>}:undefined}
      portalHome={id?{
        metrics,
        readerKey:hashToken(JSON.stringify(['board',audience,id,guardianSession])),
        allowAuto:!notice&&!periodId,
        secondary:null,
        footer:<>
          {authenticatedParent&&<form action={async()=>{
            'use server'
            const jar=await cookies()
            const session=jar.get(parentCookie)?.value
            if(session){
              await createServiceClient().from('course_guardian_session').delete().eq('token_hash',hashToken(session))
            }
            jar.delete(parentCookie)
          }} className="text-center md:col-span-2"><button className="min-h-11 text-sm text-[var(--share-muted)]">이 기기에서 보호자 인증 해제</button></form>}
          {student&&<div className="flex flex-wrap justify-center gap-5 text-sm md:col-span-2 text-[var(--share-muted)]">
            <StudentInstallButton/>

          </div>}
        </>,
      }:undefined}
      coursePanels={id?{
        home:<>
          <CourseSummary {...props} view="tasks" sheets={student?homework:undefined}
            overview={{attendance:report?.attendance ?? [], familySheets:parent?homework:undefined}}/>
          {!!tasks.length&&<Card title="개별 숙제">{tasks.map(task=><p className="py-1 text-sm" key={task.id}>{task.title} · {task.state==='submitted'?'확인 대기':task.state==='revise'?'보완 요청':'미제출'}</p>)}</Card>}
        </>,
        lessons:student?<>{video}{work||homeworkLink&&compactHomework}<CourseSummary {...props} view="lessons"/></>:null,
        score:<>{parent&&video}{parent&&homeworkLink&&(work||compactHomework)}{student&&<CourseSummary {...props} view="allTasks"/>}<CourseSummary {...props} view="score"/><VocabHistory entries={history}/>{parent&&!homeworkLink&&work}</>,
        analysis:<CourseSummary {...props} view="analysis"/>,
        wrongnote:student?<CourseSummary {...props} view="wrongnote"/>:null
      }:undefined}/>
  </Suspense>
}
