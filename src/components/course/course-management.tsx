import { Button } from '@/components/ui/button'
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs'
import { WeekVocabStatus } from '@/components/course/week-vocab-status'
import { HomeworkSheets } from '@/components/course/homework-sheets'
import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'
import { staffClasses } from '@/lib/course-access'
import { createServiceClient } from '@/lib/supabase/service'
import { WeekMockExams } from '@/components/course/week-mock-exams'
import { ActionForm } from '@/components/course/action-form'

type CourseManageParams = {classId?:string;weekId?:string;role?:string;tab?:string}

export async function CourseManagement({params,fromWeek=false}:{params:CourseManageParams;fromWeek?:boolean}) {
  const assistantOnly=params.role==='assistant'
  const {classes,teacher}=await staffClasses(assistantOnly)
  if(fromWeek && (!teacher || !classes.some(c=>c.id===params.classId))) notFound()
  if(!classes.length&&!teacher)redirect('/course?connect=1')
  if(teacher && !fromWeek) {
    const target=classes.find(c=>c.id===params.classId)
    if(!target) redirect('/dashboard')
    const classPath='/dashboard/'+target.id
    if(!params.weekId) redirect(classPath)
    const query=new URLSearchParams({tab:params.tab??'vocab'})
    const weekPath=classPath+'/weeks/'+encodeURIComponent(params.weekId)
    redirect(weekPath+'/operations?'+query)
  }
  const selected=classes.find(c=>c.id===params.classId)??classes[0]
  const header=<header className="flex flex-wrap items-center justify-between"><h1 className="text-[23px] font-bold tracking-tight">수업 운영</h1><Link href={teacher?'/dashboard':'/course/account'}>{teacher?'수업 목록':'내 계정'}</Link></header>
  if(!selected)return <main className="p-5">{header}<p>먼저 수업 목록에서 반과 주차를 등록해 주세요.</p></main>
  const classId=selected.id as string
  const db=createServiceClient()
  const today=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Seoul'}).format(new Date())
  const [weekRows,roster,assistants]=await Promise.all([
    db.from('week').select('id,week_number,start_date').eq('class_id',classId).order('start_date',{ascending:false}),
    db.from('class_student').select('student_id,student!inner(name)').eq('class_id',classId).is('left_at',null).lte('joined_at',new Date().toISOString()),
    teacher?db.from('course_membership').select('id,kakao_id,invite_expires').eq('class_id',classId):Promise.resolve({data:[],error:null})
  ])
  if(weekRows.error||roster.error||assistants.error)throw weekRows.error||roster.error||assistants.error
  const students=roster.data.map(r=>({id:String(r.student_id),name:String((r.student as unknown as {name:string}).name)}))
  const name=(id:string)=>students.find(s=>s.id===id)?.name??'이전 수강생'
  const members=teacher?await db.from('course_membership').select('id,student_id,kakao_id').in('student_id',students.map(s=>s.id)):null
  if(members?.error)throw members.error
  const week=weekRows.data.find(w=>w.id===params.weekId)??weekRows.data.find(w=>w.start_date<=today)??weekRows.data[0]
  if(fromWeek && week?.id!==params.weekId) notFound()
  const weekHref='/dashboard/'+classId+'/weeks/'+week?.id
  const initialTab=params.tab==='account'&&teacher?'account':week && (params.tab==='mock'||params.tab==='vocab')?params.tab:fromWeek||params.tab==='work'?'work':week?'vocab':'work'
  const fields={classId,weekId:week?.id??'',role:assistantOnly?'assistant':''}
  const selector=<label>학생 <select name="studentId" required>{students.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
  const tasks=week?await db.from('course_activity').select('*').eq('week_id',week.id).order('updated_at',{ascending:false}):{data:[],error:null}
  const pending = await db.from('course_activity').select('id,week_id,student_id,title,updated_at,week!inner(class_id,week_number)')
    .eq('kind','question').eq('week.class_id',classId).neq('state','confirmed').order('updated_at')
  if(pending.error) throw pending.error
  if(tasks.error)throw tasks.error
  const content=<div className="mx-auto grid w-full max-w-6xl gap-5 text-foreground [&_select]:min-h-10 [&_select]:max-w-full [&_select]:rounded-xl [&_select]:border [&_select]:bg-background [&_select]:px-3 [&_input:not([type=hidden]):not([type=checkbox]):not([type=file])]:rounded-xl [&_input:not([type=hidden]):not([type=checkbox]):not([type=file])]:border [&_input:not([type=hidden]):not([type=checkbox]):not([type=file])]:p-2">
    {fromWeek ? <header className="grid gap-3">
      <nav aria-label="현재 위치" className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
        <Link href="/dashboard">수업 목록</Link><span>›</span><Link href={'/dashboard/'+classId}>{selected.name}</Link>
        <span>›</span><Link href={weekHref}>{week?.week_number}주차</Link>
      </nav>
      <h1 className="text-2xl font-bold">수업 운영</h1>
    </header> : header}
    {!fromWeek && <form className="flex flex-wrap items-end gap-3">{assistantOnly&&<input type="hidden" name="role" value="assistant"/>}
      <label className="grid min-w-0 gap-1 text-xs font-medium text-muted-foreground">반<select className="text-sm text-foreground" name="classId" defaultValue={classId}>{classes.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
      <label className="grid gap-1 text-xs font-medium text-muted-foreground">주차<select className="text-sm text-foreground" name="weekId" defaultValue={week?.id}>{weekRows.data.map(w=><option key={w.id} value={w.id}>{w.week_number}주차</option>)}</select></label>
      <Button variant="outline" type="submit">조회</Button>
    </form>}
    <Tabs defaultValue={initialTab} key={week?.id??classId}>
      <TabsList className="max-w-full" aria-label="주차별 수업 운영">
        {week&&<><TabsTrigger value="vocab">단어시험</TabsTrigger><TabsTrigger value="mock">모의고사</TabsTrigger></>}
        <TabsTrigger value="work">수업 기록</TabsTrigger>{teacher&&<TabsTrigger value="account">계정 관리</TabsTrigger>}
      </TabsList>
      {week&&<>
        <TabsContent value="vocab" forceMount className="data-[state=inactive]:hidden"><WeekVocabStatus classId={classId} weekId={week.id} assistant={assistantOnly}/></TabsContent>
        <TabsContent value="mock" forceMount className="data-[state=inactive]:hidden"><WeekMockExams classId={classId} weekId={week.id} teacher={teacher}/></TabsContent>
      </>}
      <TabsContent value="work" forceMount className="grid gap-4 data-[state=inactive]:hidden [&>section]:grid [&>section]:gap-3 [&>section]:rounded-[20px] [&>section]:bg-card [&>section]:p-5">
    <section><h2 className="font-bold">{selected.name} 미답변 질문 · {pending.data.length}건</h2>
      {!pending.data.length && <p>모든 질문에 답변했어요.</p>}
      {pending.data.map(q=><details key={q.id}><summary className="min-h-11 cursor-pointer break-words py-2">{name(q.student_id)} · {weekRows.data.find(w=>w.id===q.week_id)?.week_number}주차 · {q.title}</summary>
        <ActionForm fields={{...fields,weekId:q.week_id,op:'review',activity:q.id,version:q.updated_at,state:'confirmed'}} label="답변 등록">
          <label>학생에게 보낼 답변<textarea name="staff_note" rows={3} required maxLength={3000} className="mt-1 w-full rounded-xl border p-3"/></label>
        </ActionForm></details>)}</section>
    {!week?<p>수업 목록에서 주차를 먼저 등록해 주세요.</p>:<>
      <HomeworkSheets fields={fields} students={students}/>
      <section><h2 className="font-bold">출결 · 주차 기록</h2>
      <details><summary>출결 입력</summary><ActionForm fields={{...fields,op:'attendance'}} label="출결 저장">{selector}<input type="date" name="date" aria-label="수업일" required defaultValue={week.start_date||today}/><select name="attendance" aria-label="출결 상태"><option value="present">출석</option><option value="late">지각</option><option value="absent">결석</option></select></ActionForm></details>
      <details><summary>자료·과제·보강·현장 질문 등록</summary><ActionForm fields={{...fields,op:'activity'}} label="등록">{selector}<select name="kind" aria-label="기록 종류">{teacher&&<><option value="material">반 전체 수업 자료</option><option value="homework">숙제</option></>}<option value="makeup">보강 영상</option><option value="question">현장 질문</option></select><input name="title" placeholder="제목 또는 질문" required maxLength={1000}/><input type="url" name="url" placeholder="자료·영상 링크"/></ActionForm></details></section>
      <section><h2 className="font-bold">확인할 기록</h2>{tasks.data.length===0&&<p>등록된 기록이 없습니다.</p>}
      {tasks.data.filter(t=>t.kind!=='question'||t.state==='confirmed').map(t=><details key={t.id}><summary>{t.student_id?name(t.student_id):'전체'} · {t.title} {t.kind!=='makeup'&&' · '+({open:'대기',submitted:'제출',confirmed:'완료',revise:'보완 요청'} as Record<string,string>)[t.state]}</summary>
        {t.url&&<a href={t.url} className="underline" target="_blank" rel="noreferrer">자료 보기</a>}{t.kind!=='makeup'&&<p>{t.response}</p>}<p>{t.staff_note}</p>
        {t.kind==='homework'&&<p>미완료 확인 {t.followups}회</p>}
        {t.kind==='homework'&&['open','revise'].includes(t.state)&&t.followups<2&&<ActionForm
          fields={{...fields,op:'followup',activity:t.id,version:t.updated_at,count:String(t.followups)}}
          label={t.followups===0?'숙제 재확인 기록':'숙제 재재확인 기록'}/>}
        {t.kind!=='makeup'&&(t.state==='submitted'||(t.kind==='question'&&t.state!=='confirmed'))&&<ActionForm fields={{...fields,op:'review',activity:t.id,version:t.updated_at}} label="확인 기록"><select aria-label="처리" name="state"><option value="confirmed">{t.kind==='question'?'답변 완료':'확인 완료'}</option>{t.kind!=='question'&&<option value="revise">보완 요청</option>}</select><input name="staff_note" placeholder="답변 또는 보완 내용" maxLength={3000}/></ActionForm>}
      </details>)}</section></>}
      </TabsContent>
      {teacher&&<TabsContent value="account" forceMount className="rounded-[20px] bg-card p-5 data-[state=inactive]:hidden">
    <section><h2 className="font-bold">학생 · 조교 계정 관리</h2>
      <ActionForm fields={{op:'invite',classId}} label="학생 초대코드 발급">{selector}</ActionForm>
      <ActionForm fields={{op:'invite',classId}} label="이 반 조교 초대코드 발급"/>
      {assistants.data.map(m=><ActionForm key={m.id} fields={{op:'revoke',classId,membership:m.id}} label={'조교 '+(m.kakao_id?'연결':'초대')+' 해제 · '+m.id.slice(-6)}/>)}
      {members?.data?.map(m=><ActionForm key={m.id} fields={{op:'revoke',classId,studentId:m.student_id,membership:m.id}} label={name(m.student_id)+' '+(m.kakao_id?'연결':'초대')+' 해제'}/>)}
    </section>
      </TabsContent>}
    </Tabs>
  </div>
  if(fromWeek) return content
  return <main className="p-4 md:p-6">{content}</main>
}
