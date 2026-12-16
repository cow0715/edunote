import {AssistantRoster} from './assistant-roster'
import { Button } from '@/components/ui/button'
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs'
import { WeekVocabStatus } from '@/components/course/week-vocab-status'
import { HomeworkSheets } from '@/components/course/homework-sheets'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { staffClasses } from '@/lib/course-access'
import { createServiceClient } from '@/lib/supabase/service'
import { WeekMockExams } from '@/components/course/week-mock-exams'
import { ActionForm } from '@/components/course/action-form'

type CourseManageParams = {result?:string;classId?:string;weekId?:string;role?:string;tab?:string}

export async function CourseManagement({params,embedded=false}:{params:CourseManageParams;embedded?:boolean}) {
  const assistantOnly=params.role==='assistant'
  const {classes,teacher}=await staffClasses(assistantOnly)
  if (embedded && (!teacher || !classes.some(c => c.id === params.classId))) throw new Error('수업 접근 권한이 없습니다.')
  if(!classes.length&&!teacher)redirect('/course?connect=1')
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
  const selected=classes.find(c=>c.id===params.classId)??classes[0]
  const header=<header className="flex flex-wrap items-center justify-between"><h1 className="text-[23px] font-bold tracking-tight">수업 운영</h1><Link className="inline-flex min-h-11 items-center" href={teacher?'/dashboard':'/course/account'}>{teacher?'수업 목록':'내 계정'}</Link></header>
  if(!selected)return <main className="p-5">{header}<p>먼저 수업 목록에서 반과 주차를 등록해 주세요.</p></main>
  const classId=selected.id as string
  if(!teacher&&params.tab==='roster')return <AssistantRoster classId={classId} result={params.result}/>
  const db=createServiceClient()
  const today=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Seoul'}).format(new Date())
  const account = embedded && params.tab === 'account'
  if (embedded && (params.tab === 'results' || params.tab === 'vocab' || params.tab === 'mock')) {
    const { data, error } = await db.from('week').select('*').eq('class_id', classId).eq('id', params.weekId).single()
    if (error || !data) throw new Error('주차를 확인해 주세요.')
    if (params.tab !== 'vocab') return <WeekMockExams resultsOnly={params.tab === 'results'} date={data.start_date} classId={classId} weekId={data.id} teacher={teacher}/>
    return <WeekVocabStatus classId={classId} weekId={data.id} assistant={!teacher}/>
  }
  const [weekRows,roster,assistants]=await Promise.all([
    db.from('week').select('id,week_number,start_date').eq('class_id',classId).order('start_date',{ascending:false}),
    db.from('class_student').select('student_id,student!inner(name)').eq('class_id',classId).is('left_at',null).lte('joined_at',new Date().toISOString()),
    account?db.from('course_membership').select('id,kakao_id,invite_expires').eq('class_id',classId):Promise.resolve({data:[],error:null})
  ])
  if(weekRows.error||roster.error||assistants.error)throw weekRows.error||roster.error||assistants.error
  const students=roster.data.map(r=>({id:String(r.student_id),name:String((r.student as unknown as {name:string}).name)}))
  const name=(id:string)=>students.find(s=>s.id===id)?.name??'이전 수강생'
  const members=account && students.length?await db.from('course_membership').select('id,student_id,kakao_id').in('student_id',students.map(s=>s.id)):null
  if(members?.error)throw members.error
  const week=weekRows.data.find(w=>w.id===params.weekId)??weekRows.data.find(w=>w.start_date<=today)??weekRows.data[0]
  if(embedded && !account && (!week || week.id!==params.weekId)) throw new Error('주차를 확인해 주세요.')
  const initialTab = week && (params.tab === 'mock' || params.tab === 'vocab') ? params.tab : 'work'
  const fields={classId,weekId:week?.id??'',role:assistantOnly?'assistant':''}
  const selector=<label>학생 <select name="studentId" required defaultValue=""><option value="" disabled>학생 선택</option>{students.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
  if (account) return (
    <section className="grid gap-2">
      <Link className="text-sm font-bold text-primary" href={'/students?view=accounts&classId='+classId}>가입 현황 및 초대 관리 →</Link>
      <ActionForm fields={{op:'invite',classId}} label="학생 초대코드 발급">{selector}</ActionForm>
      <ActionForm fields={{op:'invite',classId}} label="이 반 조교 초대코드 발급"/>
      {assistants.data.map(m=><ActionForm key={m.id} fields={{op:'revoke',classId,membership:m.id}} label={'조교 '+(m.kakao_id?'연결':'초대')+' 해제 · '+m.id.slice(-6)}/>)}
      {members?.data?.map(m=><ActionForm key={m.id} fields={{op:'revoke',classId,studentId:m.student_id,membership:m.id}} label={name(m.student_id)+' '+(m.kakao_id?'연결':'초대')+' 해제'}/>)}
    </section>
  )
  const tasks=week?await db.from('course_activity').select('*').eq('week_id',week.id).order('updated_at',{ascending:false}):{data:[],error:null}
  const pending = await db.from('course_activity').select('id,week_id,student_id,title,updated_at,week!inner(class_id,week_number)')
    .eq('kind','question').eq('week.class_id',classId).neq('state','confirmed').order('updated_at')
  if(pending.error) throw pending.error
  if(tasks.error)throw tasks.error
  const panels = <div className="min-w-0 text-sm [&_summary]:cursor-pointer [&_summary]:py-2 [&_section]:grid [&_section]:gap-3">
    <TabsContent forceMount className="data-[state=inactive]:hidden" value="sheets">
    {week ? <HomeworkSheets questions={tasks.data.filter(t=>t.kind==='question')} fields={fields} students={students}/> : <p>주차를 먼저 등록해 주세요.</p>}
    </TabsContent>
    <TabsContent forceMount className="data-[state=inactive]:hidden" value="questions">
    <section><h2 className="font-bold">{selected.name} 미답변 질문 · {pending.data.length}건</h2>
      {!pending.data.length && <p>모든 질문에 답변했어요.</p>}
      {pending.data.map(q=><details key={q.id}><summary className="min-h-11 cursor-pointer break-words py-2">{name(q.student_id)} · {weekRows.data.find(w=>w.id===q.week_id)?.week_number}주차 · {q.title}</summary>
        <ActionForm fields={{...fields,weekId:q.week_id,op:'review',activity:q.id,version:q.updated_at,state:'confirmed'}} label="답변 등록">
          <label>학생에게 보낼 답변<textarea name="staff_note" rows={3} required maxLength={3000} className="mt-1 w-full rounded-xl border p-3"/></label>
        </ActionForm></details>)}</section>
    </TabsContent>
    <TabsContent forceMount className="data-[state=inactive]:hidden" value="add">
      {!week ? <p>주차를 먼저 등록해 주세요.</p> : <section><h2 className="font-bold">무엇을 등록할까요?</h2>
      {!teacher && <details><summary>출결 입력</summary><ActionForm fields={{...fields,op:'attendance'}} label="출결 저장">{selector}<input type="date" name="date" aria-label="수업일" required defaultValue={week.start_date||today}/><select name="attendance" aria-label="출결 상태"><option value="present">출석</option><option value="late">지각</option><option value="absent">결석</option></select></ActionForm></details>}
      {[
        {kind:'material',title:'수업 자료',hint:'반 전체에 공유할 자료 제목'},
        {kind:'makeup',title:'유튜브 보강 링크',hint:'예: 1주차 보강'},
        {kind:'question',title:'현장 질문',hint:'학생이 물어본 내용'},
        {kind:'homework',title:'개별 숙제',hint:'학생이 해야 할 숙제'},
      ].filter(item=>teacher||['makeup','question'].includes(item.kind)).map(item=>
        <details key={item.kind} name="record-kind" className="rounded-xl border px-3">
          <summary className="min-h-11 content-center font-semibold">{item.title}{item.kind==='material'?' · 반 전체':' · 학생 한 명'}</summary>
          <ActionForm fields={{...fields,op:'activity',kind:item.kind}} label={item.kind==='makeup'?'학생 화면에 링크 공유':item.title+' 등록'}>
            {item.kind!=='material'&&selector}
            {item.kind==='makeup' ? <>
              <input type="hidden" name="title" value={week.week_number+'주차 보강 영상'}/>
              <label>유튜브 링크<input className="block w-full" type="url" name="url" required placeholder="https://youtu.be/…"/></label>
              <p className="text-xs text-muted-foreground">선택한 학생의 수업 화면에 링크만 표시합니다. 문자는 따로 발송하지 않습니다.</p>
            </> : <>
              <label>{item.kind==='question'?'질문':'제목'}<input name="title" className="block w-full" placeholder={item.hint} required maxLength={1000}/></label>
              <label>링크 (선택)<input className="block w-full" type="url" name="url" placeholder="https://"/></label>
            </>}
          </ActionForm>
        </details>)}
      </section>}
    </TabsContent>
    <TabsContent forceMount className="data-[state=inactive]:hidden" value="history">
      <section><h2 className="font-bold">확인할 기록</h2>{tasks.data.every(t=>t.kind==='question'&&t.state!=='confirmed')&&<p>등록된 기록이 없습니다.</p>}
      {tasks.data.filter(t=>t.kind!=='question'||t.state==='confirmed').map(t=><details key={t.id}><summary>{t.student_id?name(t.student_id):'전체'} · {t.title} {t.kind!=='makeup'&&' · '+({open:'대기',submitted:'제출',confirmed:'완료',revise:'보완 요청'} as Record<string,string>)[t.state]}</summary>
        {t.url&&<a href={t.url} className="underline" target="_blank" rel="noreferrer">자료 보기</a>}{t.kind!=='makeup'&&<p>{t.response}</p>}<p>{t.staff_note}</p>
        {t.kind==='homework'&&<p>미완료 확인 {t.followups}회</p>}
        {t.kind==='homework'&&['open','revise'].includes(t.state)&&t.followups<2&&<ActionForm
          fields={{...fields,op:'followup',activity:t.id,version:t.updated_at,count:String(t.followups)}}
          label={t.followups===0?'숙제 재확인 기록':'숙제 재재확인 기록'}/>}
        {t.kind!=='makeup'&&(t.state==='submitted'||(t.kind==='question'&&t.state!=='confirmed'))&&<ActionForm fields={{...fields,op:'review',activity:t.id,version:t.updated_at}} label="확인 기록"><select aria-label="처리" name="state"><option value="confirmed">{t.kind==='question'?'답변 완료':'확인 완료'}</option>{t.kind!=='question'&&<option value="revise">보완 요청</option>}</select><input name="staff_note" placeholder="답변 또는 보완 내용" maxLength={3000}/></ActionForm>}
      </details>)}</section></TabsContent>
  </div>
  if (embedded) return panels
  const records = <Tabs defaultValue="sheets" className="grid min-w-0 gap-3 text-sm [&_summary]:cursor-pointer [&_summary]:py-2 [&_section]:grid [&_section]:gap-3">
    <TabsList className="grid h-auto w-full grid-cols-2 gap-1 group-data-[orientation=horizontal]/tabs:h-auto sm:grid-cols-4 [&_button]:min-h-11">
      <TabsTrigger value="sheets">숙제지 받기</TabsTrigger>
      <TabsTrigger value="questions">질문 답변 {pending.data.length}</TabsTrigger>
      <TabsTrigger value="add">자료·보강·질문</TabsTrigger>
      <TabsTrigger value="history">등록 내역</TabsTrigger>
    </TabsList>
    {panels}
  </Tabs>
  const content=<div className="mx-auto grid w-full min-w-0 max-w-6xl grid-cols-1 gap-5 text-foreground [&_select]:min-h-11 [&_select]:max-w-full [&_select]:rounded-xl [&_select]:border [&_select]:bg-background [&_select]:px-3 [&_input:not([type=hidden]):not([type=checkbox]):not([type=file])]:rounded-xl [&_input:not([type=hidden]):not([type=checkbox]):not([type=file])]:border [&_input:not([type=hidden]):not([type=checkbox]):not([type=file])]:p-2">
    {header}
    {!teacher&&<Link className="inline-flex min-h-11 items-center font-semibold underline" href={'/course/manage?role=assistant&tab=roster&classId='+classId}>{selected.name} · 학생 관리 및 알림 확인</Link>}
    {!embedded && <form className="flex flex-wrap items-end gap-3">{assistantOnly&&<input type="hidden" name="role" value="assistant"/>}
      <label className="grid min-w-0 gap-1 text-xs font-medium text-muted-foreground">반<select className="min-w-0 text-base text-foreground sm:text-sm" name="classId" defaultValue={classId}>{classes.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
      <label className="grid gap-1 text-xs font-medium text-muted-foreground">주차<select className="text-base text-foreground sm:text-sm" name="weekId" defaultValue={week?.id}>{weekRows.data.map(w=><option key={w.id} value={w.id}>{w.week_number}주차</option>)}</select></label>
      <Button className="min-h-11" variant="outline" type="submit">조회</Button>
    </form>}
    <Tabs defaultValue={initialTab} key={week?.id??classId}>
      <TabsList className="max-w-full group-data-[orientation=horizontal]/tabs:h-13 [&_button]:min-h-11" aria-label="주차별 수업 운영">
        {week&&<><TabsTrigger value="vocab">단어시험</TabsTrigger><TabsTrigger value="mock">모의고사</TabsTrigger></>}
        <TabsTrigger value="work">수업 기록</TabsTrigger>
      </TabsList>
      {week&&<>
        <TabsContent value="vocab" forceMount className="data-[state=inactive]:hidden"><WeekVocabStatus classId={classId} weekId={week.id} assistant={assistantOnly}/></TabsContent>
        <TabsContent value="mock" forceMount className="data-[state=inactive]:hidden"><WeekMockExams classId={classId} weekId={week.id} teacher={teacher}/></TabsContent>
      </>}
      <TabsContent value="work" forceMount className="data-[state=inactive]:hidden">
        {records}
      </TabsContent>

    </Tabs>
  </div>
  return <main className="p-4 md:p-6">{content}</main>
}
