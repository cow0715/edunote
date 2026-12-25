import { Card } from '@/app/share/[token]/share-components'
import { stages, summary, missingPaper, type Sheet } from '@/lib/homework-sheet'
import { CourseRecords } from './course-records'
import { LearningLink as Link } from './learning-link'

type WeeklySheet = Sheet & { selfCheck?:boolean; week_id: string; week?: {week_number: number; class_id: string} }

export function HomeworkRecords({homework, student, questions, completed}: {
  homework: WeeklySheet[]
  student: boolean
  questions: {week_id: string}[]
  completed: number
}) {
  return <Card>
    <CourseRecords title={'숙제 · '+completed+'/'+homework.length+'주 완료'} entries={homework.map(row=>{
      const {status,complete,stage,done,total,madeUp,notices}=summary(row)
      const count=student ? questions.filter(q=>q.week_id===row.week_id).length : 0
      return {weekId:row.week_id,id:'homework-'+row.week_id,label:(row.week?.week_number??'해당')+'주차 · '+status,
        content:<div id={'homework-'+row.week_id} tabIndex={-1} className="grid scroll-mt-4 gap-2 border-b border-[var(--share-line)] py-3 text-sm last:border-0">
        <div className="flex flex-wrap justify-between gap-2">
          <b className={complete?'text-[var(--share-blue-deep)]':'text-[var(--share-red-deep)]'}>{homework.length===1&&row.week?.week_number+'주차 · '}{status}</b>
          <span className="text-[var(--share-muted)]">{row.submitted?stages[stage]:'접수 마감'}{total>0&&' · '+done+'/'+total+' 완료'}</span>
        </div>
        {!!row.remaining.length&&<div className="rounded-xl bg-[var(--share-box)] p-3">
          <b>{student?'보완할 숙제':'남은 숙제'}</b>
          {row.remaining.map(item=><p key={item} className="mt-1 break-words">{item}</p>)}
          {student&&(row.selfCheck&&row.submitted
            ? <Link href={'/course/task/homework/'+row.week_id} className="inline-flex min-h-11 items-center font-semibold text-[var(--share-blue-deep)]">남은 과제 체크하기</Link>
            : <p className="mt-2 text-xs">보완한 뒤 조교에게 확인받으세요.</p>)}
        </div>}
        {!!madeUp.length&&<p className="break-words text-[var(--share-blue-deep)]">보완 완료 · {madeUp.join(', ')}</p>}
        {row.submitted&&!!notices.length&&<details>
          <summary className="min-h-11 cursor-pointer py-2 text-[var(--share-muted)]">확인 이력</summary>
          {notices.map(n=><p className="break-words py-1" key={n.revision}>{stages[n.stage]} · {n.items.includes(missingPaper)?missingPaper:'미완료 '+n.items.join(', ')}</p>)}
          {complete&&<p>{stages[stage]} · 모두 완료</p>}
        </details>}
        {count>0&&<Link className="inline-flex min-h-11 items-center font-semibold text-[var(--share-blue-deep)]" href={'/course/questions?classId='+row.week?.class_id+'&weekId='+row.week_id}>이 주차 질문과 답변 보기 ({count})</Link>}
      </div>}
    })}/>
  </Card>
}
