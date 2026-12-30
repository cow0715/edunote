import { LearnerBack } from './learner-back'
import { RecordEmpty } from '@/components/course/record-empty'
import { ActionControl } from '@/components/ui/interaction'
import { Textarea as FieldTextarea } from '@/components/ui/textarea'
import { ViewStatus } from '@/components/ui/view-status'
import type { ComponentProps } from 'react'
import { Home, BookOpen, Menu, PieChart, SquarePen, ChevronDown } from 'lucide-react'
import Link from 'next/link'
import { QuestionWeekPicker } from './report-picker'
import { ActionForm } from './action-form'

export type QuestionQuery = {
  from?:string; write?:string; exam?:string; seat?:string; page?:string; tab?: string; classId?: string; weekId?: string; question?: string; source?: string; filter?: string
}
export type CourseQuestion = {
  id: string; week_id: string; title: string; state: string; staff_note: string | null
}
type QuestionProps = {
  classes: { id: string; name: string }[]
  weeks: { id: string; class_id: string; week_number: number; start_date: string }[]
  questions: CourseQuestion[]
  query: QuestionQuery
  canAsk?:boolean; writing?:boolean; problem?:{exam:string;seat:string;label:string}; page?:number; more?:boolean
  today: string
  guide?: {
    submitAction: NonNullable<ComponentProps<typeof ActionForm>['submitAction']>
    onFilter: (filter: string) => void
    onShowAll: () => void
  }
}

// Live data is scoped by the server before rendering. The guide supplies only local actions.
export function CourseQuestions({ canAsk=true, classes, weeks, questions, query, today, guide, writing, problem, page=1, more }: QuestionProps) {
  const clean = query.tab === 'home'
  const path=clean?'/questions':'/course/questions'
  const from=query.from==='home'||query.from==='lessons'?query.from:null
  const suffix=from?'&from='+from:''
  const listPath=from?path+'?from='+from:path
  const backPath=from==='home'?(clean?'/':'/course'):from==='lessons'?(clean?'/lessons':'/course?tab=lessons'):(clean?'/menu':'/course?tab=menu')
  const pageLink=(n:number)=>path+'?'+new URLSearchParams({page:String(n),...(from?{from}:{}),...(query.weekId?{weekId:query.weekId}:{}),...(query.filter?{filter:query.filter}:{})})
  const weekById = new Map(weeks.map(w=>[w.id,w]))
  const {classId:requested,weekId,question,source,filter}=query
  const selected = classes.find(c => c.id === requested) ?? classes[0]
  const options = weeks.filter(w => w.class_id === selected?.id && w.start_date <= today)
  const focus=weeks.find(w=>w.class_id===selected?.id&&w.id===weekId)
  const scoped=question?questions.filter(q=>q.id===question):focus?questions.filter(q=>q.week_id===focus.id):questions
  const visible=scoped.filter(q=>filter==='waiting'?q.state!=='confirmed':filter==='answered'?q.state==='confirmed':true)
  const prompt=focus&&options.some(w=>w.id===focus.id)&&typeof source==='string'?source.trim().slice(0,170):''
  return <main className="learner-app mx-auto grid min-h-dvh max-w-[430px] grid-cols-1 content-start gap-4 bg-[var(--share-canvas)] px-4 pt-6 pb-[calc(94px+env(safe-area-inset-bottom))] text-[var(--share-ink)]">
    <nav aria-label="주요 메뉴" className="fixed inset-x-0 bottom-0 z-30 mx-auto flex max-w-[430px] border-t border-[var(--share-line)] bg-[var(--share-canvas)] pb-safe">
      {([['홈','home','/course','/',Home],['학습','lessons','/course?tab=lessons','/lessons',BookOpen],
        ['기록','analysis','/course?tab=analysis','/analysis',PieChart],['전체','menu','/course?tab=menu','/menu',Menu]] as const).map(([name,tab,path,shortPath,Icon])=>{
        const className = 'flex flex-1 flex-col items-center gap-1 py-3 text-xs text-[var(--share-muted)] aria-[current=page]:font-bold aria-[current=page]:text-[var(--share-blue-deep)] active:opacity-60'
        const label = <><Icon size={20} aria-hidden/>{name}</>
        const active = tab === 'menu' ? 'page' : undefined
        return guide
          ? <a key={tab} aria-current={active} className={className} href={'#student/'+tab}>{label}</a>
          : <Link prefetch={false} key={tab} aria-current={active} className={className} href={clean ? shortPath : path}>{label}</Link>
      })}
    </nav>
    {!guide&&<LearnerBack href={writing?listPath:backPath} label={writing?'내 질문으로 돌아가기':from==='home'?'홈으로 돌아가기':from==='lessons'?'학습으로 돌아가기':'전체로 돌아가기'}/>}
    <div className="flex items-center justify-between gap-2">
      <h1 className="text-[27px] font-bold leading-[1.32] tracking-[-0.025em]">{writing?'질문 작성':'수업 질문'}</h1>
      {!guide&&!writing&&canAsk&&<Link prefetch={false} href={path+'?write=1'+suffix+(focus?'&weekId='+focus.id:'')}
        className="inline-flex min-h-11 items-center gap-1 rounded-xl bg-[var(--share-blue-solid)] px-4 text-sm font-bold text-[var(--share-on-solid)] active:scale-[.98]">
        <SquarePen size={16} aria-hidden/>질문 작성</Link>}
    </div>
    {writing?<section className="rounded-panel bg-[var(--share-card)] p-4">
      <p className="mb-3 text-sm text-[var(--share-body2)]">{problem?"문제 번호가 자동으로 첨부돼요. 풀이에서 막힌 부분을 적어 주세요.":"수업 주차를 선택하고 교재 이름과 문제 번호를 함께 적어 주세요."}</p>
      {!problem&&classes.length>1&&<nav aria-label="질문할 반" className="flex flex-wrap gap-x-4">{classes.map(c=>
        <Link key={c.id} prefetch={false} href={path+'?write=1&classId='+c.id+suffix} aria-current={c.id===selected?.id?'page':undefined} className="flex min-h-11 items-center text-sm aria-[current=page]:font-bold aria-[current=page]:text-[var(--share-blue-deep)]">{c.name}</Link>)}</nav>}
      {selected&&options.length?<ActionForm key={problem?.exam??selected.id} fields={{op:'ask',classId:selected.id,...(problem?{weekId:options[0].id,exam:problem.exam,seat:problem.seat}:{})}} label="질문 등록">
        {problem?<div className="grid gap-1 [overflow-wrap:anywhere]">
          <span className="text-xs text-[var(--share-muted)]">{selected.name} · {options[0].week_number}주차</span>
          <strong className="text-[var(--share-blue-deep)]">{problem.label}</strong>
        </div>:<QuestionWeekPicker initial={focus?.id} options={options.map(w=>({value:w.id,label:w.week_number+'주차 · '+w.start_date}))}/>}
        <label className="mt-2 text-sm font-semibold">질문 내용<FieldTextarea name="title" required rows={5} maxLength={problem?997-problem.label.length:1000}
          placeholder={problem?'어떤 부분이 이해되지 않았나요?':'궁금한 내용을 적어 주세요.'} defaultValue={prompt&&!problem?'['+prompt+'] ':''}
          className="mt-2 w-full rounded-xl bg-[var(--share-box-on-card)] p-3 text-base font-normal"/></label>
      </ActionForm>:<ViewStatus>아직 질문할 수 있는 수업이 없어요.</ViewStatus>}
    </section>:<>
    {(focus||question||weekId)&&<p className="flex justify-between text-sm">{focus?focus.week_number+'주차':''}{guide
      ? <ActionControl type="button" className="min-h-11" onClick={guide.onShowAll}>전체 질문 보기</ActionControl>
      : <Link prefetch={false} href={listPath}>전체 질문 보기</Link>}</p>}
    {guide&&<details open={!!prompt} className="group rounded-panel bg-[var(--share-card)] open:p-4">
      <summary className="flex min-h-14 cursor-pointer list-none items-center justify-center gap-2 rounded-[14px] bg-[var(--share-blue-solid)] px-4 text-sm font-bold text-[var(--share-on-solid)] group-open:justify-start group-open:bg-transparent group-open:px-0 group-open:text-[var(--share-ink)] [&::-webkit-details-marker]:hidden">
        <SquarePen size={17} aria-hidden/>질문 작성<ChevronDown aria-hidden size={17} className="hidden group-open:ml-auto group-open:block group-open:rotate-180"/>
      </summary>
      {options.length && selected ? <ActionForm key={selected.id} fields={{op: guide ? 'guideQuestion' : 'ask', classId:selected.id}} label="질문 등록" submitAction={guide?.submitAction}>
        {guide && <p className="text-[13px] leading-relaxed text-[var(--share-body2)]">작성한 질문은 이 화면에만 표시되고 선생님께 전송되지 않아요.</p>}
        <QuestionWeekPicker key={focus?.id} initial={focus?.id} options={options.map(w=>({value:w.id,label:w.week_number+'주차 · '+w.start_date}))}/>
        <label className="mt-2 text-sm font-semibold">질문 내용<FieldTextarea defaultValue={prompt?'['+prompt+'] ':''} placeholder="교재와 문제 번호, 궁금한 부분을 적어 주세요." className="mt-1 w-full rounded-xl bg-[var(--share-box-on-card)] p-3 text-base font-normal" name="title" rows={4} required maxLength={1000}/></label>
      </ActionForm> : <p>질문을 등록할 수업 주차가 없습니다.</p>}
    </details>}
    {!weekId&&!question&&(!!scoped.length||!!filter||page>1)&&<nav aria-label="답변 상태" className="flex gap-1.5">{[['all','전체'],['waiting','답변 대기'],['answered','답변 완료']].map(([value,name])=>{
      const className = 'flex min-h-11 flex-1 items-center justify-center rounded-full bg-[var(--share-card)] text-sm font-semibold aria-[current=page]:bg-[var(--share-ink)] aria-[current=page]:text-[var(--share-card)]'
      const active = (filter ?? 'all') === value ? 'page' : undefined
      return guide
        ? <ActionControl type="button" key={value} aria-current={active} className={className} onClick={() => guide.onFilter(value)}>{name}</ActionControl>
        : <Link key={value} prefetch={false} href={path+'?filter='+value+suffix} aria-current={active} className={className}>{name}</Link>
    })}</nav>}
    {!canAsk&&<ViewStatus className="rounded-panel bg-[var(--share-card)]">아직 질문할 수 있는 수업이 없어요. 수강 시작 후 수업일에 질문을 작성할 수 있어요.</ViewStatus>}
    {canAsk&&!writing&&!visible.length && (scoped.length||filter||page>1
      ? <RecordEmpty title="해당 상태의 질문이 없어요">다른 답변 상태를 선택해 보세요.</RecordEmpty>
      : <RecordEmpty title="첫 질문을 남겨 보세요">질문 작성에서 수업을 고르고 궁금한 내용을 적어 주세요. 오답노트에서 해설을 열면 문제 번호를 붙여 질문할 수 있어요.</RecordEmpty>)}
    {visible.map(q=><article key={q.id} className="grid min-w-0 gap-3 py-2">
      <p className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--share-muted)]">{classes.find(c=>c.id===weekById.get(q.week_id)?.class_id)?.name} · {weekById.get(q.week_id)?.week_number}주차 <span className={'rounded-full px-2.5 py-1 font-bold '+(q.state==='confirmed'?'bg-[var(--share-blue-bg)] text-[var(--share-blue-deep)]':'bg-[var(--share-card)]')}>{q.state==='confirmed'?'답변 완료':'답변 대기'}</span></p>
      <h2 className="max-w-[92%] justify-self-end whitespace-pre-wrap rounded-[20px] rounded-tr-md bg-[var(--share-blue-solid)] px-4 py-3 text-[16px] text-[var(--share-on-solid)] font-medium leading-relaxed [overflow-wrap:anywhere]">{q.title}</h2>
      {q.staff_note && <div className="max-w-[94%] justify-self-start rounded-[20px] rounded-tl-md bg-[var(--share-card)] p-4"><b className="mb-1 block text-xs text-[var(--share-blue-deep)]">선생님 답변</b><p className="whitespace-pre-wrap text-sm leading-relaxed [overflow-wrap:anywhere]">{q.staff_note}</p></div>}
    </article>)}

    {(more||page>1)&&<nav aria-label="질문 목록 페이지" className="flex justify-between text-sm font-bold text-[var(--share-blue-deep)]">
      {page>1&&<Link prefetch={false} className="min-h-11 p-3" href={pageLink(page-1)}>이전 10개</Link>}
      {more&&<Link prefetch={false} className="ml-auto min-h-11 p-3" href={pageLink(page+1)}>다음 10개</Link>}
    </nav>}
    </>}
  </main>
}
