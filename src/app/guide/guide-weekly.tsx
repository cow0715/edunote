import {
  CompletedExams, TaskLine, WeeklyCard, mockWorkRow, type WorkRow,
} from '@/components/course/course-weekly-card'
import { attendance, current, history, latest } from './learning'

const started = history.map((row, index) => ({
  id: String(index + 1), class_id: 'guide', start_date: row.date, week_number: index + 1,
}))

function homeworkRow(index: number, own: boolean): WorkRow {
  const week = started[index].id
  const done = history[index].homework
  const remaining = 5 - done
  const complete = remaining === 0
  return {
    id: 'sheet-' + week, week, name: '숙제', pending: !complete, remaining,
    homeworkProgress:complete?done+' / 5 완료':undefined,
    status: complete ? 'done' : 'homework',
    body: <>
      <TaskLine name="숙제" indicator={own ? complete : undefined} value={done + ' / 5 완료'}
        detail={complete ? undefined : '남은 범위 · 독해 워크북 12쪽'}
        note={complete ? '' : '미완료 ' + remaining + '개'} warn={!complete}/>
      {!complete && own && <p className="mt-1 pl-[25px] text-xs text-[var(--share-muted)]">마친 뒤 조교에게 확인받으세요.</p>}
    </>,
  }
}

export function GuideWeekly({ parent, left, all = false, roundCount = left ? 0 : 1 }: {
  parent: boolean
  left: number
  all?: boolean
  roundCount?: number
}) {
  const own = !parent
  const studentHome = own && !all
  const row = history[current]
  const week = started[current]
  const mock = mockWorkRow({
    exam: { id: 'mock-' + week.id, title: latest.exam.title },
    weekId: week.id, attempted: true, own, studentHome, overview: !all,
    grade: latest.result,
    left, roundCount, href: '#student/practice',
  })
  const title = week.week_number + '주차 필수 어휘'
  const vocab: WorkRow = {
    id: 'word-' + week.id, week: week.id, name: '단어시험', status: 'done', pending: false,
    completedLabel: title,
    body: <TaskLine name="단어시험" detail={title} indicator={studentHome || undefined}
      value={row.vocab + ' / 30개'} note="통과"/>,
  }
  if (all && own && !mock.pending) return <CompletedExams/>
  const thisWeek = all ? own ? [mock] : [mock, vocab] : [mock, vocab, homeworkRow(current, own)]
  const past = all ? [] : history.slice(0, current).flatMap((entry, i) =>
    entry.homework < 5 ? [homeworkRow(i, own)] : [])
  return <WeeklyCard thisWeek={thisWeek} past={past} started={started}
    own={own} all={all} overview={all ? undefined : { attendance }}
    studentHome={studentHome} guardianHome={parent && !all} extra={false}/>
}
