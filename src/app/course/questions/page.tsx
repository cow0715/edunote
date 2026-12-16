import { HomepageQuestionsLink } from '@/components/course/homepage-links'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { ActionForm } from '@/components/course/action-form'
import { activeClasses, studentAccount } from '@/lib/course-access'
import { createServiceClient } from '@/lib/supabase/service'

export default async function Questions({searchParams}: {searchParams: Promise<{classId?: string;weekId?:string;question?:string}>}) {
  const student = await studentAccount()
  if (!student) redirect('/course')
  const ids = await activeClasses(student)
  if (!ids.length) redirect('/course?connect=1')
  const db = createServiceClient()
  const today = new Intl.DateTimeFormat('sv-SE', {timeZone:'Asia/Seoul'}).format(new Date())
  const [classes, weeks, questions] = await Promise.all([
    db.from('class').select('id,name').in('id', ids).order('name'),
    db.from('week').select('id,class_id,week_number,start_date').in('class_id', ids).order('start_date', {ascending:false}),
    db.from('course_activity').select('id,week_id,title,state,staff_note,week!inner(class_id,week_number)').eq('student_id', student)
      .eq('kind','question').in('week.class_id',ids).order('updated_at',{ascending:false}),
  ])
  if (classes.error || weeks.error || questions.error) throw classes.error || weeks.error || questions.error
  const weekById = new Map(weeks.data.map(w=>[w.id,w]))
  const {classId:requested,weekId,question}=await searchParams
  const selected = classes.data.find(c => c.id === requested) ?? classes.data[0]
  const options = weeks.data.filter(w => w.class_id === selected?.id && w.start_date <= today)
  const focus=weeks.data.find(w=>w.class_id===selected?.id&&w.id===weekId)
  const visible=question?questions.data.filter(q=>q.id===question):focus?questions.data.filter(q=>q.week_id===focus.id):questions.data
  return <main className="mx-auto grid max-w-[430px] gap-3 px-4 py-6">
    <Link href="/course" className="flex min-h-11 items-center text-sm">← 내 수업</Link>
    <h1 className="text-2xl font-bold">수업 질문</h1>
    {focus&&<p className="flex justify-between text-sm">{focus.week_number}주차<Link href="/course/questions">전체 질문 보기</Link></p>}
    <details className="rounded-[20px] bg-[var(--share-card)] p-4">
      <summary className="min-h-11 cursor-pointer py-2 font-bold">질문 작성</summary>
      {classes.data.length > 1 && <nav aria-label="질문할 반" className="flex flex-wrap gap-3">{classes.data.map(c =>
        <Link key={c.id} href={'?classId='+c.id} aria-current={selected?.id===c.id?'page':undefined} className="min-h-11 py-2 aria-[current=page]:underline">{c.name}</Link>)}</nav>}
      {options.length && selected ? <ActionForm key={selected.id} fields={{op:'ask',classId:selected.id}} label="질문 등록">
        <label>수업 주차 <select className="min-h-11" name="weekId" defaultValue={focus?.id}>{options.map(w=><option key={w.id} value={w.id}>{w.week_number}주차 · {w.start_date}</option>)}</select></label>
        <label>질문 내용<textarea className="mt-1 w-full rounded-xl border p-3" name="title" rows={4} required maxLength={1000}/></label>
      </ActionForm> : <p>질문을 등록할 수업 주차가 없습니다.</p>}
    </details>
    {!visible.length && <p>아직 등록된 질문이 없어요.</p>}
    {visible.map(q=><article key={q.id} className="grid gap-2 rounded-[20px] bg-[var(--share-card)] p-4">
      <p className="text-xs">{classes.data.find(c=>c.id===weekById.get(q.week_id)?.class_id)?.name} · {weekById.get(q.week_id)?.week_number}주차 · {q.state==='confirmed'?'답변 완료':'답변 대기'}</p>
      <h2 className="whitespace-pre-wrap break-words font-bold">{q.title}</h2>
      {q.staff_note && <div className="rounded-xl bg-[var(--share-box-on-card)] p-3"><b>답변</b><p className="whitespace-pre-wrap break-words">{q.staff_note}</p></div>}
    </article>)}
    <HomepageQuestionsLink/>
  </main>
}
