import { HomeworkRecords } from '@/components/course/homework-records'
import { dayLabel, summary } from '@/lib/homework-sheet'
import { history } from './learning'

const sheets = history.map(({ homework }, index) => {
  const week = index + 1
  return {
    week_id: String(week), week: { week_number: week, class_id: 'guide' },
    submitted: true, revision: 0, checks: 0,
    completed: Array.from({ length: homework }, (_, i) => dayLabel(i)),
    remaining: homework < 5 ? ['독해 워크북 12쪽'] : [],
  }
}).reverse()

const completed = sheets.filter(row => summary(row).complete).length

export function GuideHomework({ parent, questions = [] }: { parent: boolean; questions?: {week_id:string}[] }) {
  return <HomeworkRecords homework={sheets} student={!parent} questions={questions} completed={completed}/>
}
