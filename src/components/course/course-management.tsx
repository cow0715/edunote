import { AlertMessage } from '@/components/ui/interaction'
import { Input as FieldInput } from '@/components/ui/input'
import { Textarea as FieldTextarea } from '@/components/ui/textarea'
import { ViewStatus } from '@/components/ui/view-status'
import { NativeSelect } from '@/components/ui/native-select'
import {rosterAtDate} from '@/lib/week-roster'
import {AssistantAttendance, AssistantTabs, AssistantRosterLink} from './assistant-week'
import {AssistantRoster} from './assistant-roster'
import { Button } from '@/components/ui/button'
import { TabsContent } from '@/components/ui/tabs'
import { WeekVocabStatus } from '@/components/course/week-vocab-status'
import { HomeworkSheets } from '@/components/course/homework-sheets'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { buildWeekDisplayMap, type ClassPeriod } from '@/lib/class-periods'
import { staffClasses } from '@/lib/course-access'
import { createServiceClient } from '@/lib/supabase/service'
import { WeekMockExams } from '@/components/course/week-mock-exams'
import { ActionForm } from '@/components/course/action-form'
import { MakeupRecord, RecordStudentSelect } from './makeup-record'

type CourseManageParams = {fromTab?:string;record?:string;result?:string;classId?:string;weekId?:string;role?:string;tab?:string}

export async function CourseManagement({params,embedded=false}:{params:CourseManageParams;embedded?:boolean}) {
  const assistantOnly=params.role==='assistant'
  const {classes,teacher}=await staffClasses(assistantOnly)
  if (embedded && (!teacher || !classes.some(c => c.id === params.classId))) throw new Error('수업 접근 권한이 없습니다.')
  if(!classes.length&&!teacher)redirect('/course/account?role=assistant')
  if(teacher && !embedded) {
    const target=classes.find(c=>c.id===params.classId)
    if(!target) redirect('/dashboard')
    const classPath='/dashboard/'+target.id
    if (params.tab === 'account') redirect(classPath+'?panel=account')
    if(!params.weekId) redirect(classPath)
    const query=new URLSearchParams({tab:params.tab??'vocab'})
    const weekPath=classPath+'/weeks/'+encodeURIComponent(params.weekId)
    redirect(weekPath+'?'+query)
  }
  if(params.classId&&!classes.some(c=>c.id===params.classId))return <main className="grid gap-4 p-4">
    <AlertMessage>선택한 반에 접근할 수 없습니다.</AlertMessage><Link className="inline-flex min-h-11 items-center font-semibold underline" href="/course/manage?role=assistant">담당 반 다시 선택</Link>
  </main>
  const selected=classes.find(c=>c.id===params.classId)??classes[0]
  const header=(weekId?:string)=><header className="flex flex-wrap items-center justify-between gap-2">
    <h1 className="text-xl font-bold tracking-tight sm:text-2xl">수업 운영</h1>
    <div className="flex items-center gap-2 text-sm font-medium sm:gap-4">
      {!teacher&&selected&&<AssistantRosterLink classId={selected.id} weekId={weekId}/>}
      <Link className="inline-flex min-h-11 items-center px-1" href={teacher?'/dashboard':'/course/account?role=assistant'}>{teacher?'수업 목록':'내 계정'}</Link>
    </div>
  </header>
  if(!selected)return <main className="p-5">{header()}<p>먼저 수업 목록에서 반과 주차를 등록해 주세요.</p></main>
  const classId=selected.id as string
  if(!teacher&&params.tab==='roster')return <AssistantRoster classId={classId} result={params.result} weekId={params.weekId} fromTab={params.fromTab} record={params.record}/>
  const db=createServiceClient()
  const today=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Seoul'}).format(new Date())
  const account = embedded && params.tab === 'account'
  if (embedded && params.tab==='prep'){
    const weekId=params.weekId!
    const week=await db.from('week').select('id').eq('id',weekId).eq('class_id',classId).single()
    if(week.error||!week.data)throw Error('주차를 확인해 주세요.')
    const [exam,vocab]=await Promise.all([
      db.from('course_exam').select('title').eq('week_id',weekId).order('created_at',{ascending:false}).limit(1),
      db.from('vocab_test').select('title,vocab_test_item(count)').eq('week_id',weekId).eq('is_active',true).order('created_at',{ascending:false}).limit(1)
    ])
    if(exam.error||vocab.error)throw Error('시험 준비 상태를 확인하지 못했습니다.')
    const count=vocab.data[0]?.vocab_test_item?.[0]?.count
    const ready=Number(!!exam.data.length)+Number(!!count)
    return <div className="grid min-w-0 gap-2">
      <p className="font-semibold tabular-nums">시험 준비 · {ready}/2종 등록</p>
      <progress className="h-1.5 w-full overflow-hidden rounded-full bg-muted accent-[var(--share-blue)] [&::-webkit-progress-bar]:bg-muted [&::-webkit-progress-value]:bg-[var(--share-blue)]" aria-label="등록한 시험 종류" value={ready} max={2}/>
      <p className="[overflow-wrap:anywhere]">모의고사 · {exam.data.length?'등록 완료 · '+exam.data[0].title:'미등록'}</p>
      <p>단어 시험 · {count?count+'문항 저장 완료':'미구성'}</p>
      <p className="text-xs text-muted-foreground">{!exam.data.length&&!count?'이번 주에 진행할 시험만 아래에서 구성하세요.':ready===2?'주차 홈에서 입력 기간과 학부모 공개 범위를 확인하세요.':'진행하지 않는 시험은 비워 두셔도 됩니다.'}</p>
    </div>
  }
  if (embedded && (params.tab === 'results' || params.tab === 'vocab' || params.tab === 'mock')) {
    const { data, error } = await db.from('week').select('*').eq('class_id', classId).eq('id', params.weekId).single()
    if (error || !data) throw new Error('주차를 확인해 주세요.')
    if (params.tab !== 'vocab') return <WeekMockExams resultsOnly={params.tab === 'results'} date={data.start_date} classId={classId} weekId={data.id} teacher={teacher}/>
    return <WeekVocabStatus classId={classId} weekId={data.id} assistant={!teacher} date={data.start_date}/>
  }
  const [weekRows,roster,periods]=await Promise.all([
    db.from('week').select('id,class_id,week_number,start_date,course_tasks').eq('class_id',classId).order('start_date',{ascending:false}),
    db.from('class_student').select('student_id,joined_at,left_at,student!inner(name)').eq('class_id',classId).is('left_at',null).lte('joined_at',new Date().toISOString()),
    account?Promise.resolve({data:[],error:null}):db.from('class_period').select('*').eq('class_id',classId).order('sort_order').order('start_date'),
  ])
  if(weekRows.error||roster.error)throw weekRows.error||roster.error
  if(periods.error)throw periods.error
  const displayWeeks=buildWeekDisplayMap(weekRows.data,periods.data as ClassPeriod[])
  const weekLabel=(id:string)=>displayWeeks.get(id)?.displayLabel??'주차 미정'
  const enrolled=roster.data.map(r=>({id:String(r.student_id),name:String((r.student as unknown as {name:string}).name)}))
  const name=(id:string)=>enrolled.find(s=>s.id===id)?.name??'이전 수강생'
  const members=account && enrolled.length?await db.from('course_membership').select('id,student_id,kakao_id').in('student_id',enrolled.map(s=>s.id)):null
  if(members?.error)throw members.error
  const week=weekRows.data.find(w=>w.id===params.weekId)??weekRows.data.find(w=>w.start_date&&w.start_date<=today)??weekRows.data[0]
  if(embedded && !account && (!week || week.id!==params.weekId)) throw new Error('주차를 확인해 주세요.')
  if(!embedded&&params.weekId&&params.weekId!==week?.id)return <main className="grid gap-4 p-4">{header()}
    <AlertMessage>선택한 주차가 이 반에 없습니다. 반과 주차를 다시 확인해 주세요.</AlertMessage>
    <Link className="inline-flex min-h-11 items-center font-semibold underline" href={'/course/manage?role=assistant&classId='+classId}>{selected.name} 주차 다시 선택</Link>
  </main>
  const day=week?.start_date
  const [attendance,sheets,scores,recipients,checks]=await Promise.all([
    week&&!account&&day?db.from('attendance').select('student_id,status,scanned_at,manual_arrival,qr_partial,qr_notice,qr_review').eq('class_id',classId).eq('date',day):{data:[],error:null},
    week&&!account?db.from('course_homework_sheet').select('student_id').eq('week_id',week.id):{data:[],error:null},
    week&&!account?db.from('week_score').select('student_id').eq('week_id',week.id):{data:[],error:null},
    week&&!account?db.from('course_exam_recipient').select('student_id,course_exam!inner(week_id)').eq('course_exam.week_id',week.id):{data:[],error:null},
    week&&!account?db.from('course_vocab_check').select('student_id,vocab_test!inner(week_id)').eq('vocab_test.week_id',week.id):{data:[],error:null},
  ])
  if(attendance.error||sheets.error||scores.error||recipients.error||checks.error)throw Error('주차별 수강 명단을 확인하지 못했습니다.')
  const recorded=[...attendance.data,...sheets.data,...scores.data,...recipients.data,...checks.data].map(r=>r.student_id)
  const ids=new Set(rosterAtDate(roster.data,week?.start_date??null,recorded).map(r=>r.student_id))
  const students=account?enrolled:enrolled.filter(s=>ids.has(s.id))
  const fields={classId,weekId:week?.id??'',role:!teacher?'assistant':''}
  const selector=<RecordStudentSelect students={students}/>
  if (account) return (
    <section className="grid gap-2">
      <Link className="inline-flex min-h-11 items-center text-sm font-bold text-primary" href={'/students?view=accounts&classId='+classId}>가입 현황 및 초대 관리 →</Link>
      <Link className="inline-flex min-h-12 items-center justify-between rounded-xl border bg-card px-4 font-semibold hover:bg-muted" href={'/assistants?classId='+classId}>
        조교 관리 <span aria-hidden>→</span>
      </Link>
      {members?.data?.map(m=><ActionForm key={m.id} fields={{op:'revoke',classId,studentId:m.student_id,membership:m.id}} label={name(m.student_id)+' '+(m.kakao_id?'연결':'초대')+' 해제'}/>)}
    </section>
  )
  const tasks=week?await db.from('course_activity').select('*').eq('week_id',week.id).order('updated_at',{ascending:false}):{data:[],error:null}
  const pending = await db.from('course_activity').select('id,week_id,student_id,title,updated_at,week!inner(class_id,week_number)')
    .eq('kind','question').eq('week.class_id',classId).neq('state','confirmed').order('updated_at')
  if(pending.error) throw pending.error
  if(tasks.error)throw tasks.error
  const records=tasks.data.filter(t=>t.kind!=='homework')
  const panels = <div className="min-w-0 text-sm [overflow-wrap:anywhere] [&_section]:min-w-0 [&_section]:grid-cols-1 [&_summary]:cursor-pointer [&_summary]:py-2 [&_section]:grid [&_section]:gap-3">
    {!teacher&&week&&<TabsContent value="attendance" forceMount className="data-[state=inactive]:hidden">
      {day?<AssistantAttendance key={week.id+day} day={day} fields={fields}
        students={students.map(s=>({...s,arrival:attendance.data.find(a=>a.student_id===s.id),status:attendance.data.find(a=>a.student_id===s.id)?.status??''}))}
        historical={attendance.data.filter(a=>!ids.has(a.student_id)).length}/>:<p>수업일이 지정되지 않았습니다. 아래에서 입력할 날짜를 직접 선택하세요.</p>}
      {!teacher && <details><summary className="min-h-11 content-center">다른 날짜 출결 입력</summary><ActionForm fields={{...fields,op:'attendance'}} label="출결 저장">{selector}<FieldInput className="h-11 min-w-0 max-w-full text-base sm:text-sm" type="date" name="date" aria-label="수업일" required defaultValue={week.start_date??''}/><NativeSelect className="h-11 text-base sm:text-sm" name="attendance" aria-label="출결 상태"><option value="present">출석</option><option value="late">지각</option><option value="absent">결석</option></NativeSelect></ActionForm></details>}
    </TabsContent>}
    <TabsContent forceMount className="data-[state=inactive]:hidden" value="sheets">
    {week&&!students.length?<p>이 주차에는 숙제지를 입력할 수 있는 학생이 없습니다.</p>:week ? <HomeworkSheets studentManaged={selected.learning_mode==='csat'} tasks={week.course_tasks} questions={tasks.data.filter(t=>t.kind==='question')} fields={fields} students={students}/> : <p>주차를 먼저 등록해 주세요.</p>}
    </TabsContent>
    <TabsContent forceMount className="data-[state=inactive]:hidden" value="questions">
    <section><h2 className="font-bold [overflow-wrap:anywhere]">{selected.name} 미답변 질문 · {pending.data.length}건</h2>
      {week&&<details className="rounded-xl bg-card px-3">
        <summary className="min-h-11 cursor-pointer content-center font-semibold">현장 질문 기록</summary>
        <ActionForm fields={{...fields,op:'activity',kind:'question'}} label="현장 질문 등록">
          {selector}
          <label>질문<FieldInput name="title" className="mt-1 block min-h-11 w-full text-base" placeholder="학생이 물어본 내용" required maxLength={1000}/></label>
          <label>링크 (선택)<FieldInput name="url" className="mt-1 block min-h-11 w-full text-base" type="url" placeholder="https://"/></label>
        </ActionForm>
      </details>}
      {!pending.data.length && <p>모든 질문에 답변했어요.</p>}
      {pending.data.map(q=><details key={q.id}><summary className="min-h-11 cursor-pointer content-center break-words py-2">{name(q.student_id)} · {weekLabel(q.week_id)} · {q.title}</summary>
        <ActionForm fields={{...fields,weekId:q.week_id,op:'review',activity:q.id,version:q.updated_at,state:'confirmed'}} label="답변 등록">
          <label>학생에게 보낼 답변<FieldTextarea name="staff_note" rows={3} required maxLength={3000} className="mt-1 w-full rounded-xl border p-3 text-base sm:text-sm"/></label>
        </ActionForm></details>)}</section>
    </TabsContent>
    <TabsContent forceMount className="data-[state=inactive]:hidden" value="add">
      {!week ? <p>주차를 먼저 등록해 주세요.</p> : <section><h2 className="font-bold">학생별 기록 <span className="ml-1 text-xs font-normal text-muted-foreground">{weekLabel(week.id)}</span></h2>
      <MakeupRecord fields={fields} students={students} weekLabel={weekLabel(week.id)}/>
      </section>}
    </TabsContent>
    <TabsContent forceMount className="data-[state=inactive]:hidden" value="history">
      <section><h2 className="font-bold">확인할 기록</h2>{records.every(t=>t.kind==='question'&&t.state!=='confirmed')&&<ViewStatus>등록된 기록이 없습니다.</ViewStatus>}
      {records.filter(t=>t.kind!=='question'||t.state==='confirmed').map(t=><details key={t.id}><summary className="min-h-11 content-center">{t.student_id?name(t.student_id):'전체'} · {t.title} {t.kind!=='makeup'&&' · '+({open:'대기',submitted:'제출',confirmed:'완료',revise:'보완 요청'} as Record<string,string>)[t.state]}</summary>
        {t.url&&<a href={t.url} className="inline-flex min-h-11 items-center underline" target="_blank" rel="noreferrer">자료 보기</a>}{t.kind!=='makeup'&&<p>{t.response}</p>}<p>{t.staff_note}</p>
      </details>)}</section></TabsContent>
  </div>
  if (embedded) return panels
  const content=<div className="mx-auto grid w-full min-w-0 max-w-6xl grid-cols-1 gap-3 text-foreground sm:gap-5 [&_select]:min-h-11 [&_select]:max-w-full [&_select]:rounded-xl [&_select]:border [&_select]:bg-background [&_select]:px-3 [&_input:not([type=hidden]):not([type=checkbox]):not([type=file])]:rounded-xl [&_input:not([type=hidden]):not([type=checkbox]):not([type=file])]:border [&_input:not([type=hidden]):not([type=checkbox]):not([type=file])]:p-2">
    {header(week?.id)}
    <div className="grid grid-cols-1 gap-2 border-b pb-3 sm:grid-cols-2 sm:gap-4 sm:pb-5">
      <form key={classId} className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-end gap-2">
        <input type="hidden" name="role" value="assistant"/>
        <label className="grid min-w-0 items-center gap-1 text-[13px] min-[390px]:grid-cols-[auto_minmax(0,1fr)] min-[390px]:gap-2 font-medium text-muted-foreground">담당 반<NativeSelect className="w-full min-w-0 text-base text-foreground" name="classId" defaultValue={classId}>{classes.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</NativeSelect></label>
        <Button className="min-h-11 w-20 px-2" variant="outline" type="submit">반 이동</Button>
      </form>
      {week&&<form key={week.id} className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-end gap-2">
        <input type="hidden" name="role" value="assistant"/><input type="hidden" name="classId" value={classId}/>
        <label className="grid min-w-0 items-center gap-1 text-[13px] min-[390px]:grid-cols-[auto_minmax(0,1fr)] min-[390px]:gap-2 font-medium text-muted-foreground">수업 주차<NativeSelect className="w-full min-w-0 text-base text-foreground" name="weekId" defaultValue={week.id}>{weekRows.data.map(w=><option key={w.id} value={w.id}>{weekLabel(w.id)} · {w.start_date??'날짜 미정'}</option>)}</NativeSelect></label>
        <Button className="min-h-11 w-20 px-2" variant="outline" type="submit">주차 이동</Button>
      </form>}
    </div>
    <AssistantTabs records={panels} hasWeek={!!week} questions={pending.data.length} key={week?.id??classId}>
      {week&&<>
        <TabsContent value="vocab" forceMount className="data-[state=inactive]:hidden"><WeekVocabStatus classId={classId} weekId={week.id} assistant={!teacher} rosterIds={students.map(s=>s.id)}/></TabsContent>
        <TabsContent value="mock" forceMount className="data-[state=inactive]:hidden"><WeekMockExams classId={classId} weekId={week.id} teacher={teacher}/></TabsContent>
      </>}
    </AssistantTabs>
  </div>
  return <main className="course-workspace min-h-dvh p-4 pb-[max(24px,env(safe-area-inset-bottom))] [overflow-wrap:anywhere] md:p-6">{content}</main>
}
