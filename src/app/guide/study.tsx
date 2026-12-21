import type { ReviewQuestion } from '@/app/share/[token]/reading-review'
import { CourseExplanation, CoursePractice } from '@/components/course/course-practice'
import { MockRetryFields, TaskScreen } from '@/components/course/task-screen'
import { nextMockRound, type MockRound } from '@/lib/mock-retries'
import { latest, questions } from './learning'

function Paper({question}: {question: typeof questions[number]}) {
  return <article className="grid gap-3 text-[15px] leading-relaxed">
    <strong>{question.prompt}</strong>
    <p lang="en" className="rounded-xl border border-current/20 p-3">{question.lead}</p>
    <p lang="en" className="whitespace-pre-line">{question.text}</p>
  </article>
}

const review: ReviewQuestion[] = latest.result.wrong.map(({number}) => {
  const q = questions.find(item => item.number === number)!
  return {
    id: String(number), number, numberLabel: number+'번', typeName: q.type,
    passage: null, stem: q.prompt, choices: [...'①②③④⑤'], correct: q.answer,
    mine: latest.answers[number-1], explanation: q.hint, layout: 'markers',
    paper: <Paper question={q}/>, commentary: <p className="leading-relaxed">{q.hint}</p>,
  }
})

export function GuideStudy({query}: {query: URLSearchParams}) {
  const q = review.find(item => String(item.number) === query.get('review'))
  if (!q) return null
  const mode = query.get('practice')
  if (!mode) return <CourseExplanation title={latest.exam.title} question={q}
    points={latest.items[q.number-1].points} askHref={'/course/questions?number='+q.number}/>
  const batch = mode === 'all' ? review : mode === 'type' ? review.filter(r=>r.typeName===q.typeName) : [q]
  return <CoursePractice questions={batch} fallback="#student/wrongnote"/>
}

export function GuideRetry({left,rounds,onSubmit}: {
  left: number[]
  rounds: MockRound[]
  onSubmit: (rounds: MockRound[]) => void
}) {
  const {exam, items, answers, week} = latest
  return <TaskScreen title={exam.title} week={week}
    kind={left.length ? (rounds.length+1)+'차 모의고사 재시험' : '답안 제출 완료'}>
    {left.length ? <MockRetryFields classId="guide" weekId={exam.week_id} exam={exam.id}
      revision={rounds.length} left={left} items={items}
      paperFor={n => review.find(q=>q.number===n)?.paper}
      submitAction={async (_,form) => {
        const next = nextMockRound(items,answers,rounds,form)
        onSubmit([...rounds,next])
        window.scrollTo(0,0)
        return {ok:true, message:'재시험을 제출했어요.'}
      }}/> :
      <p role="status">{rounds.length}차 재시험 통과 · 최초 성적은 {latest.result.score}점으로 유지돼요.</p>}
  </TaskScreen>
}
