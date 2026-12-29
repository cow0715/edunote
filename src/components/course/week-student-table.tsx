import { after } from 'next/server'
import { refreshAttendanceReceipts } from '@/lib/attendance-receipts'
import {ActionForm} from './action-form'
import {summary} from '@/lib/homework-sheet'
import { createServiceClient } from '@/lib/supabase/service'
import { rosterAtDate } from '@/lib/week-roster'
import { gradeCourseAttempt, type CourseItem } from '@/lib/course-exam'
import type { QuizRound, SelfMark } from '@/lib/course-vocab-quiz'
import { mockRetryProgress, type MockRound } from '@/lib/mock-retries'
import { WeekOverview } from './week-overview'
import { labels, stage } from './week-vocab-status'

type Props = {
  classId: string
  weekId: string
  date: string | null
  exams: { id: string; title: string; results_public?: boolean; items: CourseItem[] }[]
  recipients: { exam_id: string; student_id: string }[]
  attempts: { exam_id: string; student_id: string; answers: number[]; retry_rounds: MockRound[] }[]
}

// Render only after the staff/class/week check in CourseManagement.
export async function WeekStudentTable({classId,weekId,date,exams,recipients,attempts}:Props) {
  const db = createServiceClient()
  const [members,attendance,tests,scores,policy,sheets,questions] = await Promise.all([
    db.from('class_student').select('student_id,joined_at,left_at,created_at,student!inner(name,share_token)').eq('class_id',classId),
    date ? db.from('attendance').select('student_id,status,note,scanned_at,manual_arrival,qr_partial,qr_notice,qr_review').eq('class_id',classId).eq('date',date) : {data:[],error:null},
    db.from('vocab_test').select('id,title,is_active').eq('week_id',weekId).order('created_at',{ascending:false}),
    db.from('week_score').select('student_id').eq('week_id',weekId),
    db.from('week').select('course_policy,course_tasks,class!inner(learning_mode)').eq('id',weekId).single(),
    db.from('course_homework_sheet').select('student_id,submitted,completed,remaining,revision,checks').eq('week_id',weekId),
    db.from('course_activity').select('id,week!inner(class_id)',{head:true,count:'exact'})
      .eq('kind','question').eq('week.class_id',classId).neq('state','confirmed'),
  ])
  if(policy.error||sheets.error)throw new Error('수업 설정 조회 실패')
  if (members.error || attendance.error || tests.error || scores.error) throw new Error('수강 명단 조회 실패')
  if(attendance.data.some(row=>['accepted','unknown'].includes(row.qr_notice)))after(refreshAttendanceReceipts)
  const checks = tests.data.length ? await db.from('course_vocab_check')
    .select('student_id,test_id,marked_items,online_rounds').in('test_id',tests.data.map(t=>t.id)) : {data:[],error:null}
  if (checks.error) throw checks.error
  const activeIds=tests.data.filter(t=>t.is_active).map(t=>t.id)
  const online=activeIds.length?await db.from('course_online_vocab').select('test_id,published_at,course_online_attempt(student_id,status)').in('test_id',activeIds):{data:[],error:null}
  if(online.error)throw new Error('온라인 시험 현황 조회 실패')
  const recorded = [...attendance.data,...scores.data,...recipients,...attempts,...checks.data,...sheets.data].map(row=>row.student_id)
  const names = new Map(rosterAtDate(members.data,date,recorded).map(row=>
    [row.student_id,(row.student as unknown as {name:string}).name] as const))
  const unmatchedAttendance=attendance.data.filter(record=>!names.has(record.student_id)).length
  const students = [...names].sort((a,b)=>a[1].localeCompare(b[1],'ko'))
  const status = new Map(attendance.data.map(row=>[row.student_id,row]))
  const assigned = new Set(recipients.map(r=>r.exam_id+'/'+r.student_id))
  const submissions = new Map(attempts.map(a=>[a.exam_id+'/'+a.student_id,a]))
  const marks = new Map(checks.data.map(row=>[row.test_id+'/'+row.student_id,row]))
  const words = tests.data.filter(t=>t.is_active || checks.data.some(row=>row.test_id===t.id))
  const rows = students.map(([id,name])=>{
    const record=status.get(id)
    const mock=exams.map(exam=>{
      const key=exam.id+'/'+id
      const attempt=submissions.get(key)
      const answers=attempt?.answers
      const result=answers && gradeCourseAttempt(exam.items,answers)
      return {title:exam.title,assigned:assigned.has(key)||!!answers,
        score:result ? result.score+' / '+result.total+'점':null,
        retry:result ? mockRetryProgress(result.wrong,attempt?.retry_rounds) : null,
        answers:exam.items.map((item,index)=>({answer:item.answer,selected:answers?.[index]??0,type:item.type}))}
    })
    const vocab=words.map(test=>{
      const row=marks.get(test.id+'/'+id)
      const items=(row?.marked_items??[]) as (SelfMark & {number?:number})[]
      const rounds=(row?.online_rounds??[]) as QuizRound[]
      const state=stage(!!row,rounds,items)
      const paper=online.data.find(p=>p.test_id===test.id)
      const attempt=paper?.course_online_attempt?.find((a:{student_id:string})=>a.student_id===id)
      const onlineLabel=attempt?.status==='failed'?'채점 확인 필요':attempt?.status==='draft'?'응시 중':attempt?'채점 중':paper&&!paper.published_at?'공개 전':'미입력'
      return {title:test.title,active:test.is_active,score:row?items.filter(item=>!item.missed).length+' / '+items.length:null,
        state:row?labels[state]:test.is_active?onlineLabel:'종료',retry:state==='retry'||state==='retryOpen',
        missed:items.flatMap((item,i)=>item.missed?[item.number??i+1]:[]),
        rounds:rounds.map(round=>({paper:!!round[0]?.paper,total:round.length,
          correct:round.filter(item=>item.verdict==='correct').length,
          wrong:round.filter(item=>item.verdict==='wrong').map(item=>item.word),
          pending:round.filter(item=>!item.verdict||item.verdict==='review').length}))}
    })
    const sheet=sheets.data.find(t=>t.student_id===id)
    const member=members.data.find(m=>m.student_id===id)
    const historical=!!member?.left_at
    const token=(member?.student as unknown as {share_token?:string})?.share_token
    const assignedTasks=!!policy.data.course_tasks?.length&&(policy.data.class as unknown as {learning_mode:string})?.learning_mode==='csat'
    return {id,name,historical,assignedTasks,token:historical?undefined:token,homework:sheet?summary(sheet).status:'미접수',arrival:record,attendance:record?.status??'',note:record?.note??null,mock,vocab}
  })
  const late=members.data.filter(m=>!m.left_at&&date&&new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Seoul'}).format(new Date(m.joined_at))>date)
  const grants=late.length?await db.from('course_week_extra').select('*').eq('week_id',weekId):{data:[],error:null}
  if(grants.error)throw grants.error
  return <><WeekOverview unmatchedAttendance={unmatchedAttendance} questions={questions.error?null:questions.count} legacyMock={exams.map(e=>!!e.results_public)} policy={policy.data.course_policy} titles={[exams[0]?.title,words[0]?.title]} rows={rows} date={date} classId={classId} weekId={weekId}/>
  {!!late.length&&<details className="rounded-xl border p-4"><summary className="cursor-pointer">수강 시작 전 주차 열어주기 · {late.length}명</summary>
  <p className="my-2 text-muted-foreground">기존 기록은 유지되며 입력 기간은 이 주차 설정을 따릅니다.</p>
  {late.map(m=>{const saved=grants.data.find(g=>g.student_id===m.student_id)
  return <ActionForm key={m.student_id} fields={{classId,weekId,op:'extraWeek',studentId:m.student_id}} label="접근 설정 저장">
    <b>{(m.student as unknown as {name:string}).name}</b>
    {['material','mock','vocab'].map((name,i)=><label key={name}><input type="checkbox" defaultChecked={!!saved?.[name]} name={name}/> {['수업 자료','모의고사','단어시험'][i]}</label>)}
  </ActionForm>})}</details>}</>
}
