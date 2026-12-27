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
        const previous=chronological[chronological.length-index-2]?.result
        const delta=previous && previous.total===result.total ? result.score-previous.score : null
        const left=rounds?.at(-1)?.remaining.length??result.wrong.length
        const week=weeks.find(w=>w.id===exam.week_id)
        const wrongNumbers = new Set(result.wrong.map(q=>q.number))
        return {weekId:exam.week_id,id:'mock-'+exam.id, label:[week ? week.week_number+'주차' : null, exam.title, result.score+'점'].filter(Boolean).join(' · '),
          content:<article id={'mock-'+exam.id} tabIndex={-1} className="scroll-mt-4 rounded-[20px] bg-[var(--share-card)] p-5">
          <p className="mb-1 text-xs font-semibold text-[var(--share-muted)]">{week?.week_number}주차 · 첫 시험</p>
          <h3 className="text-sm font-bold">{exam.title}</h3>
          <div className="my-3 flex items-baseline gap-2 tabular-nums"><strong className="text-[32px] leading-none tracking-tight">{result.score}</strong><span className="text-sm font-bold text-[var(--share-muted)]">/ {result.total}점</span>{result.grade && <b>{result.grade}등급</b>}</div>
          {delta!==null&&<p className="mb-2 text-xs text-[var(--share-body2)]">직전 시험 대비 {delta===0?'동일':(delta>0?'+':'')+delta+'점'}</p>}
          <div aria-hidden="true" className="flex gap-0.5">{items.map((_,i)=><span key={i} className={'h-2 min-w-0 flex-1 rounded-sm '+(wrongNumbers.has(i+1)?'bg-[var(--share-red)]':'bg-[var(--share-blue)]')}/>)}</div>
          <div className="mt-2 flex gap-4 text-xs font-semibold text-[var(--share-body2)]"><span>정답 {result.correct}개</span><span>오답 {result.wrong.length}개</span></div>
          {rounds&&result.wrong.length>0&&<div className="mt-3 border-t border-[var(--share-line)] pt-3 text-sm text-[var(--share-body2)]">
            <b>{reviewLabel(result.wrong.length,left)}</b>

          </div>}
        </article>,
          extra:null}
      })}>
        <CourseExamHistory results={chronological} own={own}/>
      </CourseRecords>
    </section>
}
