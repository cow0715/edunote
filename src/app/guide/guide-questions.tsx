'use client'

import { useState } from 'react'
import { CourseQuestions, type CourseQuestion } from '@/components/course/course-questions'
import { history } from './learning'

const classes = [{ id: 'guide', name: '수능 영어' }]
const weeks = history.map(({ date }, index) => ({
  id: String(index + 1), class_id: 'guide', week_number: index + 1, start_date: date,
})).reverse()
export const initialQuestions: CourseQuestion[] = [
  {
    id: 'guide-39', week_id: '3', title: '[모의고사 39번] 문장 삽입에서 앞 문장과 뒷문장 중 어느 쪽을 먼저 봐야 하나요?',
    state: 'open', staff_note: null,
  },
  {
    id: 'guide-38', week_id: '3', title: '[모의고사 38번] 문장을 넣을 자리가 두 곳으로 보여요. 어떻게 구별하나요?',
    state: 'confirmed', staff_note: '주어진 문장에서 지시어나 연결어를 찾아 앞 문장과 짝지어 보세요. 그다음 뒤 문장까지 이어 읽으면 흐름이 끊기는 곳을 가려낼 수 있어요.',
  },
  {
    id: 'guide-36', week_id: '3', title: '[모의고사 36번] 글의 순서를 정할 때 어떤 단서를 찾으면 좋을까요?',
    state: 'confirmed', staff_note: '처음 등장하는 대상에 동그라미를 치고, 그 대상을 다시 가리키는 표현에 밑줄을 그어 보세요. 소개하는 문단이 먼저 와야 해요.',
  },
]

export function GuideQuestions({source,weekId,rows,onAdd}: {
  source?: string
  weekId?: string
  rows: CourseQuestion[]
  onAdd: (question: CourseQuestion) => void
}) {
  const [filter, setFilter] = useState('all')
  const [dismissed, setDismissed] = useState(false)
  const focus = dismissed ? undefined : source ? weeks[0].id : weekId

  async function addQuestion(_: unknown, fields: FormData) {
    const week = weeks.find(row => row.id === fields.get('weekId'))
    const title = String(fields.get('title') ?? '').trim()
    if (!week || !title || (focus && source && title === '[' + source.trim().slice(0,170) + ']') || title.length > 1000) {
      return { ok: false, message: '수업 주차와 질문 내용을 확인해 주세요.' }
    }
    onAdd({id:'local-'+rows.length, week_id:week.id, title, state:'open', staff_note:null})
    setFilter('all')
    if (focus && week.id !== focus) setDismissed(true)
    return { ok: true, message: '체험 목록에만 추가했어요. 선생님께 전송되지 않았어요.' }
  }

  return <CourseQuestions classes={classes} weeks={weeks} questions={rows} today={weeks[0].start_date}
    query={{ filter, weekId: focus, source: focus ? source : undefined }}
    guide={{ submitAction: addQuestion, onFilter: setFilter, onShowAll: () => setDismissed(true) }}/>
}
