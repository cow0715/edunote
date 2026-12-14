import { HomepageLinks } from '@/components/course/homepage-links'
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
import { CourseSummary, courseExamOverview, courseVocabHistory, loadCourse } from './course-summary'
import { gradeCourseAttempt, type CourseItem } from '@/lib/course-exam'
import { roundStatus } from '@/lib/course-vocab-quiz'
import { createServiceClient } from '@/lib/supabase/service'
import { VocabHistory } from './vocab-history'

export async function LearningPortal({id,token,periodId,audience,notice}:{
  notice?:string;id:string|null; token:string; periodId?:string; audience:'student'|'parent'
}) {
  const parent=audience==='parent'
  const authenticatedParent=parent&&!!(await cookies()).get(parentCookie)
  const courseRequest=id?loadCourse(id,periodId,parent):Promise.resolve(null)
  const homeworkRequest=courseRequest.then(async course=>{
    if (!course || !id) return {data:[],error:null}
    return await createServiceClient().from('course_homework_sheet')
      .select('week_id,submitted,completed,remaining,checks,revision,course_homework_notice(stage,revision,items)').eq('student_id',id).in('week_id',course.weekIds)
  })
  const [report,course,overview,history,sheets]=await Promise.all([
    id?loadReport(token,periodId??null).then(async response=>response.ok?await response.json() as ShareData:undefined):undefined,
    courseRequest,
    id?courseExamOverview(id,periodId,parent):undefined,
    id?courseVocabHistory(id,periodId,parent):[],
    homeworkRequest,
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
  const status=history.map(entry=>{
    const last=entry.rounds.at(-1)
    return last?roundStatus(last,entry.rounds.length-1):entry.marks.some(m=>m.missed)?'retry':'passed'
  })
  const scores=course?.exams.flatMap(exam=>{
    const attempt=course.attempts.find(a=>a.exam_id===exam.id)
    if (!attempt || (!student&&!exam.results_public)) return []
    const result=gradeCourseAttempt(exam.items as CourseItem[],attempt.answers)
    return [{weekId:exam.week_id,week:course.weeks.find(w=>w.id===exam.week_id)?.week_number,title:exam.title,score:result.score,total:result.total,
      date:course.weeks.find(w=>w.id===exam.week_id)?.start_date??''}]
  }).sort((a,b)=>b.date.localeCompare(a.date))??[]
  const tasks=course?.activities.filter(item=>item.kind==='homework'&&item.state!=='confirmed')??[]
  const props={studentId:id??'',periodId,parent}
  const questions=student?course?.activities.filter(item=>item.kind==='question')??[]:[]
  const work=homework.length>0&&<Card title="숙제지 확인" aside={completed+' / '+homework.length+'주 완료'}>
    {homework.map((row:Sheet & {week_id:string;week?:{week_number:number;class_id:string}})=>{
      const {status,complete,stage,done,total,madeUp,notices}=summary(row)
      const count=questions.filter(q=>q.week_id===row.week_id).length
      return <div key={row.week_id} className="grid gap-2 border-b border-[var(--share-line)] py-3 text-sm last:border-0">
        <div className="flex flex-wrap justify-between gap-2">
          <b>{row.week?.week_number}주차 · {status}</b>
          <span className="text-[var(--share-muted)]">{row.submitted?stages[stage]:'접수 마감'}{total>0&&' · '+done+'/'+total+' 완료'}</span>
        </div>
        {!!row.remaining.length&&<div className="rounded-xl bg-[var(--share-box)] p-3">
          <b>{student?'보완할 숙제':'남은 숙제'}</b>
          {row.remaining.map(item=><p key={item} className="mt-1 break-words">{item}</p>)}
          {student&&<p className="mt-2 text-xs">보완한 뒤 조교에게 확인받으세요.</p>}
        </div>}
        {!!madeUp.length&&<p className="break-words text-[var(--share-blue-deep)]">보완 완료 · {madeUp.join(', ')}</p>}
        {row.submitted&&!!notices.length&&<details>
          <summary className="min-h-10 cursor-pointer py-2 text-[var(--share-muted)]">확인 이력</summary>
          {notices.map(n=><p className="break-words py-1" key={n.revision}>{stages[n.stage]} · {n.items.includes(missingPaper)?missingPaper:'미완료 '+n.items.join(', ')}</p>)}
          {complete&&<p>{stages[stage]} · 모두 완료</p>}
        </details>}
        {count>0&&<Link className="py-2 font-semibold text-[var(--share-blue)]" href={'/course/questions?classId='+row.week?.class_id+'&weekId='+row.week_id}>이 주차 질문과 답변 보기 ({count})</Link>}
      </div>
    })}
  </Card>
  const latestSheet=homework[0]
  const pending=homework.filter(row=>!summary(row).complete)
  const materials=course?.activities.filter(t=>t.kind==='material'&&t.url)??[]
  const highlights=Array.from(new Set([...pending.slice(0,2),...(latestSheet&&!pending.length?[latestSheet]:[])]))
  const compactHomework=<Card title={student?'숙제 확인':'숙제 현황'} aside={pending.length?'미완료 '+pending.length+'주':homework.length?'모두 완료':''}>
    {!homework.length&&<p className="text-sm text-[var(--share-muted)]">조교가 숙제지를 확인하면 여기에 표시돼요.</p>}
    {highlights.map(row=><div key={row.week_id} className="py-1 text-sm">
      <div className="flex justify-between"><b>{row.week?.week_number}주차 · {summary(row).status}</b>
      {row.submitted&&<span>{summary(row).done}/{summary(row).total} 완료</span>}</div>
      {row.remaining.length>0&&<p className="mt-1 text-xs text-[var(--share-muted)]">{row.remaining.join(', ')}</p>}
    </div>)}
  </Card>
  const trend=scores.filter((s,i)=>scores.findIndex(t=>t.weekId===s.weekId)===i).slice(0,4).reverse()
  return <Suspense fallback={null}>
    <ShareClient key={notice??'portal'} report={report} params={Promise.resolve({token})} audience={audience}
      rates={{homework:homework.length?Math.round(completed/homework.length*100):null,
        vocab:status.length?Math.round(status.filter(s=>s==='passed').length/status.length*100):null}}
      canSubmit={student} courseExam={overview}
      courseVocab={student&&history.length?{count:history.reduce((n,h)=>n+h.mistakes.length,0),panel:<VocabHistory entries={history} notes/>}:undefined}
      coursePanels={id?{
        home:<>
          <CourseSummary {...props} view="tasks"/>
          {!!tasks.length&&<Card title="개별 숙제">{tasks.map(task=><p className="py-1 text-sm" key={task.id}>{task.title} · {task.state==='submitted'?'확인 대기':task.state==='revise'?'보완 요청':'미제출'}</p>)}</Card>}
          {compactHomework}
          {student&&materials.length>0&&<Card title="수업 자료">{materials.slice(0,3).map(t=><a className="flex min-h-11 items-center justify-between gap-2 text-sm font-bold" href={t.url!} key={t.id} target="_blank" rel="noreferrer">{t.title}<span aria-hidden>↗</span></a>)}</Card>}
          {student&&<HomepageLinks/>}
          {parent&&trend.length>0&&<Card title="모의고사 성적 변화" aside="최초 점수">
            {trend.map(s=><div key={s.weekId} className="flex items-center gap-3 py-2 text-xs">
              <span>{s.week}주차</span><div className="h-2 flex-1 overflow-hidden rounded-full bg-[var(--share-box)]"><div className="h-full rounded-full bg-[var(--share-blue)]" style={{width:(s.total?s.score/s.total*100:0)+'%'}}/></div><b>{s.score}/{s.total}점</b>
            </div>)}
          </Card>}
          {authenticatedParent&&<form action={async()=>{
            'use server'
            const jar=await cookies()
            const session=jar.get(parentCookie)?.value
            if(session){
              const {hashToken}=await import('@/lib/course-access')
              await createServiceClient().from('course_guardian_session').delete().eq('token_hash',hashToken(session))
            }
            jar.delete(parentCookie)
          }} className="text-center"><button className="min-h-11 text-sm text-[var(--share-muted)]">이 기기에서 보호자 인증 해제</button></form>}
          {student&&<div className="flex flex-wrap justify-center gap-5 text-sm text-[var(--share-muted)]">
            <StudentInstallButton/>
            <Link href="/course/account" className="py-3">내 계정</Link>
          </div>}
        </>,
        lessons:student?<>{video}{work||homeworkLink&&compactHomework}<CourseSummary {...props} view="lessons"/></>:null,
        score:<>{parent&&video}{parent&&homeworkLink&&(work||compactHomework)}{student&&<CourseSummary {...props} view="allTasks"/>}<CourseSummary {...props} view="score"/><VocabHistory entries={history}/>{parent&&!homeworkLink&&work}</>,
        analysis:<>{scores.length>1&&<Card title="모의고사 성적 추이">{scores.slice(0,6).reverse().map((s,i)=><div key={i} className="mb-3 text-xs">
          <div className="mb-1 flex justify-between gap-2"><span>{s.title}</span><b>{s.score}/{s.total}점</b></div>
          <div className="h-2 rounded-full bg-[var(--share-box)]"><div className="h-full rounded-full bg-[var(--share-blue)]" style={{width:(s.total?s.score/s.total*100:0)+'%'}}/></div>
        </div>)}</Card>}<CourseSummary {...props} view="analysis"/></>,
        wrongnote:student?<CourseSummary {...props} view="wrongnote"/>:null
      }:undefined}/>
  </Suspense>
}
