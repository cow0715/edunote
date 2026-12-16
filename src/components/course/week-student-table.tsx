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
  exams: { id: string; title: string; items: CourseItem[] }[]
  recipients: { exam_id: string; student_id: string }[]
  attempts: { exam_id: string; student_id: string; answers: number[]; retry_rounds: MockRound[] }[]
}

// Render only after the staff/class/week check in CourseManagement.
export async function WeekStudentTable({classId,weekId,date,exams,recipients,attempts}:Props) {
  const db = createServiceClient()
  const [members,attendance,tests,scores] = await Promise.all([
    db.from('class_student').select('student_id,joined_at,left_at,created_at,student!inner(name)').eq('class_id',classId),
    date ? db.from('attendance').select('student_id,status,note').eq('class_id',classId).eq('date',date) : {data:[],error:null},
    db.from('vocab_test').select('id,title,is_active').eq('week_id',weekId).order('created_at',{ascending:false}),
    db.from('week_score').select('student_id').eq('week_id',weekId),
  ])
  if (members.error || attendance.error || tests.error || scores.error) throw new Error('수강 명단 조회 실패')
  const checks = tests.data.length ? await db.from('course_vocab_check')
    .select('student_id,test_id,marked_items,online_rounds').in('test_id',tests.data.map(t=>t.id)) : {data:[],error:null}
  if (checks.error) throw checks.error
  const recorded = [...attendance.data,...scores.data,...recipients,...attempts,...checks.data].map(row=>row.student_id)
  const names = new Map(rosterAtDate(members.data,date,recorded).map(row=>
    [row.student_id,(row.student as unknown as {name:string}).name] as const))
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
      return {title:test.title,score:row?items.filter(item=>!item.missed).length+' / '+items.length:null,
        state:row?labels[state]:test.is_active?'미입력':'종료',retry:state==='retry'||state==='retryOpen',
        missed:items.flatMap((item,i)=>item.missed?[item.number??i+1]:[]),
        rounds:rounds.map(round=>({paper:!!round[0]?.paper,total:round.length,
          correct:round.filter(item=>item.verdict==='correct').length,
          wrong:round.filter(item=>item.verdict==='wrong').map(item=>item.word),
          pending:round.filter(item=>!item.verdict||item.verdict==='review').length}))}
    })
    return {id,name,attendance:record?.status??'',note:record?.note??null,mock,vocab}
  })
  return <WeekOverview rows={rows} date={date} classId={classId} weekId={weekId}/>
}
