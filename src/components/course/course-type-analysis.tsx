import { CourseAnalysisCharts, type TypePoint } from './course-analysis-charts'
import Link from 'next/link'
import type { CourseItem, gradeCourseAttempt } from '@/lib/course-exam'

type ExamResult = {exam:{id:string;title:string;package_name?:string|null}; items:CourseItem[]; result:ReturnType<typeof gradeCourseAttempt>}
type Miss = ExamResult['result']['wrong'][number]

export function WrongItem({exam, question, reviewHref}: {exam:ExamResult['exam'];question:Miss;reviewHref?:string}) {
  const label = <><b>{question.number}번</b><span className="flex-1">{question.type}</span></>
  const row = 'flex min-h-11 items-center gap-3 text-sm'
  return exam.package_name ? <Link className={row} prefetch={false} href={reviewHref ?? `/course/review/${exam.id}/${question.number}`}>
    {label}<span className="text-xs text-[var(--share-blue)]">해설 ›</span>
  </Link> : <p className={row}>{label}<span>내 답 {question.selected||'미응답'} · 정답 {question.answer}</span></p>
}

export function CourseWrongExam({exam,result,reviewHref}:Pick<ExamResult,'exam'|'result'>&{reviewHref?:(n:number)=>string}) {
  const count=result.wrong.length
  const first=result.wrong[0]
  return <article className="rounded-[20px] bg-[var(--share-card)] p-4">
    <h3 className="font-bold">{exam.title}</h3>
    {first ? <>
      {exam.package_name && <Link prefetch={false} className="my-2 flex min-h-11 items-center justify-center rounded-xl bg-[var(--share-box-on-card)] text-sm font-bold text-[var(--share-blue-deep)]"
        href={reviewHref ? reviewHref(first.number)+'&practice=all' : `/course/review/${exam.id}/${first.number}?practice=all`}>오답 {count}문항 다시 풀기</Link>}
      <details><summary className="min-h-11 cursor-pointer content-center text-sm">문항별 해설 보기 · {count}문항</summary>
        <ul className="divide-y divide-[var(--share-line)]">{result.wrong.map(q=><li key={q.number}><WrongItem exam={exam} question={q} reviewHref={reviewHref?.(q.number)}/></li>)}</ul>
      </details>
    </>:<p className="mt-2 text-sm">모두 맞혔어요.</p>}
  </article>
}

export function CourseTypeAnalysis({results,practiceHref,typePracticeHref}:{results:ExamResult[];practiceHref?:(examId:string,seat:number)=>string;typePracticeHref?:(type:string)=>string}) {
  const stats=new Map<string,{items:number;misses:number;exams:number;missedExams:number;points:TypePoint[]}>()
  for (const {exam,items,result} of results) {
    const wrong=new Set(result.wrong.map(q=>q.number))
    const byType=new Map<string,{total:number;misses:number}>()
    items.forEach((item,i)=>{
      const count=byType.get(item.type)??{total:0,misses:0}
      count.total++
      if(wrong.has(i+1)) count.misses++
      byType.set(item.type,count)
    })
    for (const [type,count] of byType) {
      const stat=stats.get(type)??{items:0,misses:0,exams:0,missedExams:0,points:[]}
      stat.items+=count.total
      stat.misses+=count.misses
      stat.exams++
      if(count.misses) stat.missedExams++
      stat.points.push({title:exam.title,total:count.total,correct:count.total-count.misses,available:!!exam.package_name})
      stats.set(type,stat)
    }
  }
  const ordered=[...stats].sort(([,a],[,b])=>b.missedExams-a.missedExams || b.misses/b.items-a.misses/a.items || b.misses-a.misses)
  const latest=results.at(-1)
  if(!latest) return null
  const latestTypes=new Set(latest.result.wrong.map(q=>q.type))
  const pick=ordered.find(([type])=>latestTypes.has(type))
  const type=pick?.[0]
  const evidence=pick?.[1]
  const misses=latest.result.wrong.filter(q=>q.type===type)
  const href=practiceHref && latest.exam.package_name && misses.length ? practiceHref(latest.exam.id,misses[0].number) : null
  const ranked=pick?[pick,...ordered.filter(row=>row!==pick)]:ordered
  return <>
    <section className="rounded-[16px] bg-[var(--share-box-on-card)] p-4">
      <p className="text-xs font-semibold text-[var(--share-muted)]">{latest.exam.title} · 최근 시험</p>
      <h3 className="mt-2 text-xl font-extrabold">{type?type+'부터 복습해 보세요.':'이번 시험은 모두 맞혔어요.'}</h3>
      {evidence && <><p className="mt-2 text-sm">이번 시험에서 이 유형 {evidence.points.at(-1)?.total}문항 중 {misses.length}문항을 틀렸어요.</p>
        <p className="mt-1 text-xs text-[var(--share-muted)]">{results.length===1?'첫 시험의 유형별 결과':`출제 ${evidence.exams}회 중 ${evidence.missedExams}회에서 오답 · 총 ${evidence.items}문항 중 ${evidence.misses}문항`}</p></>}
      {href && <Link prefetch={false} href={href} className="mt-3 flex min-h-11 items-center justify-center rounded-xl bg-primary px-3 text-sm font-bold text-primary-foreground">{type} 오답 {misses.length}문항 바로 풀기</Link>}
    </section>
    <CourseAnalysisCharts series={ranked.map(([name,s])=>({name,total:s.items,misses:s.misses,points:s.points,practiceHref:typePracticeHref?.(name)}))}/>
  </>
}
