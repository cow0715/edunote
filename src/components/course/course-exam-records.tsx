import {reviewLabel} from '@/lib/mock-retries'
import type { ComponentProps } from 'react'
import { CourseExamHistory } from './course-type-analysis'
import { CourseRecords } from './course-records'

type RecordResult = ComponentProps<typeof CourseExamHistory>['results'][number] & { exam: { week_id: string } }

export function CourseExamRecords({chronological, weeks, own}: {
  chronological: RecordResult[]
  weeks: { id: string; week_number: number }[]
  own: boolean
}) {
  return <section className="grid gap-3">
      <CourseRecords title="모의고사 성적 기록" entries={[...chronological].reverse().map(({exam,result,items,rounds},index) => {
        const remaining=rounds?.at(-1)?.remaining??result.wrong.map(q=>q.number)
        const left=remaining.length
        const week=weeks.find(w=>w.id===exam.week_id)
        const previous=chronological[chronological.length-index-2]?.result
        const delta=previous && previous.total===result.total ? result.score-previous.score : null
        return {weekId:exam.week_id,id:'mock-'+exam.id, label:[week ? week.week_number+'주차' : null, exam.title, result.score+'점'].filter(Boolean).join(' · '),
          content:<article id={'mock-'+exam.id} tabIndex={-1} className="learner-surface scroll-mt-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-bold text-[var(--share-muted)]">{week?.week_number}주차 · 첫 시험</p>
            {delta!==null&&<span className="rounded-full bg-[var(--share-blue-bg)] px-3 py-1 text-xs font-bold text-[var(--share-blue-deep)]">직전 시험 대비 {delta===0?'동일':(delta>0?'+':'')+delta+'점'}</span>}
          </div>
          <h3 className="mt-4 break-words text-[18px] font-extrabold">{exam.title}</h3>
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 tabular-nums">
            <div className="flex items-baseline gap-1">
              <b className="text-[38px] leading-none font-bold tracking-tight text-[var(--share-ink)]">{result.score}</b>
              <span className="text-sm text-[var(--share-body2)]">/ {result.total}점</span>
            </div>
            {result.grade&&<b className="rounded-xl bg-[var(--share-blue-bg)] px-3 py-1.5 text-sm text-[var(--share-blue-deep)]">{result.grade}등급</b>}
          </div>
          <div className="mt-5 h-3 overflow-hidden rounded-full bg-[var(--share-line-strong)]" aria-hidden>
            <div className="h-full rounded-full bg-[var(--share-blue)]" style={{width:(items.length?100*result.correct/items.length:0)+'%'}}/>
          </div>
          <div className="mt-2 flex justify-between text-[13px] font-semibold"><span>정답 {result.correct}개</span><span>오답 {result.wrong.length}개</span></div>
          {result.wrong.length>0&&<div className="mt-4 grid gap-2 border-t border-[var(--share-line-strong)] pt-3">
            {rounds&&<b className="text-[13px]">{reviewLabel(result.wrong.length,left)}</b>}
            {left>0&&<div className="flex flex-wrap items-center gap-1.5 text-xs text-[var(--share-body2)]">{rounds?"남은 오답 번호":"오답 번호"}
              {remaining.map(n=><span key={n} className="rounded-lg bg-[var(--share-box-on-card)] px-2 py-1 font-bold">{n}번</span>)}
            </div>}
          </div>}
        </article>,
          extra:null}
      })}>
        <CourseExamHistory results={chronological} own={own}/>
      </CourseRecords>
    </section>
}
