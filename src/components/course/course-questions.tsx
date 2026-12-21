import type { ComponentProps } from 'react'
import { Home, BookOpen, ClipboardList, PieChart, MessageCircle, SquarePen, ChevronDown } from 'lucide-react'
import Link from 'next/link'
import { QuestionWeekPicker } from './report-picker'
import { ActionForm } from './action-form'

export type QuestionQuery = {
  tab?: string; classId?: string; weekId?: string; question?: string; source?: string; filter?: string
}
export type CourseQuestion = {
  id: string; week_id: string; title: string; state: string; staff_note: string | null
}
type QuestionProps = {
  classes: { id: string; name: string }[]
  weeks: { id: string; class_id: string; week_number: number; start_date: string }[]
  questions: CourseQuestion[]
  query: QuestionQuery
  today: string
  guide?: {
    submitAction: NonNullable<ComponentProps<typeof ActionForm>['submitAction']>
    onFilter: (filter: string) => void
    onShowAll: () => void
  }
}

// Live data is scoped by the server before rendering. The guide supplies only local actions.
export function CourseQuestions({ classes, weeks, questions, query, today, guide }: QuestionProps) {
  const clean = query.tab === 'home'
  const weekById = new Map(weeks.map(w=>[w.id,w]))
  const {classId:requested,weekId,question,source,filter}=query
  const selected = classes.find(c => c.id === requested) ?? classes[0]
  const options = weeks.filter(w => w.class_id === selected?.id && w.start_date <= today)
  const focus=weeks.find(w=>w.class_id===selected?.id&&w.id===weekId)
  const scoped=question?questions.filter(q=>q.id===question):focus?questions.filter(q=>q.week_id===focus.id):questions
  const visible=scoped.filter(q=>filter==='waiting'?q.state!=='confirmed':filter==='answered'?q.state==='confirmed':true)
  const prompt=focus&&options.some(w=>w.id===focus.id)&&typeof source==='string'?source.trim().slice(0,170):''
  return <main className="mx-auto grid min-h-dvh max-w-[430px] grid-cols-1 content-start gap-3 bg-[var(--share-canvas)] px-4 pt-3 pb-[calc(94px+env(safe-area-inset-bottom))] text-[var(--share-ink)]">
    <nav aria-label="주요 메뉴" className="fixed inset-x-0 bottom-0 z-30 mx-auto flex max-w-[430px] border-t border-[var(--share-line)] bg-[var(--share-canvas)] pb-safe">
      {([['홈','home','/course','/',Home],['수업','lessons','/course?tab=lessons','/lessons',BookOpen],
        ['시험','score','/course?tab=score','/exams',ClipboardList],['분석','analysis','/course?tab=analysis','/analysis',PieChart],
        ['질문','questions','/course/questions','/questions',MessageCircle]] as const).map(([name,tab,path,shortPath,Icon])=>{
        const className = 'flex flex-1 flex-col items-center gap-1 py-3 text-xs text-[var(--share-muted)] aria-[current=page]:font-bold aria-[current=page]:text-[var(--share-blue-deep)] active:opacity-60'
        const label = <><Icon size={20} aria-hidden/>{name}</>
        const active = tab === 'questions' ? 'page' : undefined
        return guide
          ? <a key={tab} aria-current={active} className={className} href={'#student/'+tab}>{label}</a>
          : <Link key={tab} aria-current={active} className={className} href={clean ? shortPath : path}>{label}</Link>
      })}
    </nav>
    <h1 className="text-[23px] font-bold leading-[1.32] tracking-[-0.025em]">수업 질문</h1>
    {focus&&<p className="flex justify-between text-sm">{focus.week_number}주차{guide
      ? <button type="button" className="min-h-11" onClick={guide.onShowAll}>전체 질문 보기</button>
      : <Link href="/course/questions">전체 질문 보기</Link>}</p>}
    <details open={!!prompt} className="group rounded-[20px] bg-[var(--share-card)] open:p-4">
      <summary className="flex min-h-12 cursor-pointer list-none items-center justify-center gap-2 rounded-[14px] bg-[var(--share-blue-solid)] px-4 text-sm font-bold text-[var(--share-on-solid)] group-open:justify-start group-open:bg-transparent group-open:px-0 group-open:text-[var(--share-ink)] [&::-webkit-details-marker]:hidden">
        <SquarePen size={17} aria-hidden/>질문 작성<ChevronDown aria-hidden size={17} className="hidden group-open:ml-auto group-open:block group-open:rotate-180"/>
      </summary>
      {!guide && classes.length > 1 && <nav aria-label="질문할 반" className="flex flex-wrap gap-3">{classes.map(c =>
        <Link key={c.id} href={'?classId='+c.id} aria-current={selected?.id===c.id?'page':undefined} className="min-h-11 py-2 aria-[current=page]:underline">{c.name}</Link>)}</nav>}
      {options.length && selected ? <ActionForm key={selected.id} fields={{op: guide ? 'guideQuestion' : 'ask', classId:selected.id}} label="질문 등록" submitAction={guide?.submitAction}>
        {guide && <p className="text-[13px] leading-relaxed text-[var(--share-body2)]">작성한 질문은 이 화면에만 표시되고 선생님께 전송되지 않아요.</p>}
        <QuestionWeekPicker key={focus?.id} initial={focus?.id} options={options.map(w=>({value:w.id,label:w.week_number+'주차 · '+w.start_date}))}/>
        <label className="mt-2 text-sm font-semibold">질문 내용<textarea defaultValue={prompt?'['+prompt+'] ':''} placeholder="교재와 문제 번호, 궁금한 부분을 적어 주세요." className="mt-1 w-full rounded-xl bg-[var(--share-box-on-card)] p-3 text-base font-normal" name="title" rows={4} required maxLength={1000}/></label>
      </ActionForm> : <p>질문을 등록할 수업 주차가 없습니다.</p>}
    </details>
    {!focus&&!question&&!!scoped.length&&<nav aria-label="답변 상태" className="flex rounded-xl bg-[var(--share-card)] p-1">{[['all','전체'],['waiting','답변 대기'],['answered','답변 완료']].map(([value,name])=>{
      const className = 'flex min-h-11 flex-1 items-center justify-center rounded-lg text-sm font-semibold aria-[current=page]:bg-[var(--share-blue-bg)] aria-[current=page]:text-[var(--share-blue-deep)]'
      const active = (filter ?? 'all') === value ? 'page' : undefined
      return guide
        ? <button type="button" key={value} aria-current={active} className={className} onClick={() => guide.onFilter(value)}>{name}</button>
        : <Link key={value} href={'/course/questions?filter='+value} aria-current={active} className={className}>{name}</Link>
    })}</nav>}
    {!visible.length && <p className="py-10 text-center text-sm text-[var(--share-muted)]">{scoped.length?'해당 상태의 질문이 없어요.':'오답노트에서 해설을 열면 문제 번호를 붙여 질문할 수 있어요.'}</p>}
    {visible.map(q=><article key={q.id} className="grid gap-2 rounded-[20px] bg-[var(--share-card)] p-4">
      <p className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--share-muted)]">{classes.find(c=>c.id===weekById.get(q.week_id)?.class_id)?.name} · {weekById.get(q.week_id)?.week_number}주차 <span className={'rounded-full px-2.5 py-1 font-bold '+(q.state==='confirmed'?'bg-[var(--share-blue-bg)] text-[var(--share-blue-deep)]':'bg-[var(--share-box)]')}>{q.state==='confirmed'?'답변 완료':'답변 대기'}</span></p>
      <h2 className="whitespace-pre-wrap text-[15px] font-bold leading-relaxed [overflow-wrap:anywhere]">{q.title}</h2>
      {q.staff_note && <div className="rounded-xl bg-[var(--share-box-on-card)] p-3"><b>답변</b><p className="whitespace-pre-wrap text-sm leading-relaxed [overflow-wrap:anywhere]">{q.staff_note}</p></div>}
    </article>)}

  </main>
}
