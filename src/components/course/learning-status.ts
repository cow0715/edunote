import type { WorkRow } from './course-weekly-card'

type Task = Pick<WorkRow, 'name'|'status'|'remaining'|'review'|'reviewLeft'>

export function examState(row: Task) {
  if (row.name !== '모의고사' && row.name !== '단어시험') return
  switch(row.status) {
    case 'input': return row.name === '모의고사' ? '미응시' : '결과 입력 전'
    case 'retry': return '재시험 대기'
    case 'open': return '응시 중'
    case 'review': return '조교 확인 중'
    case 'unpublished': return '공개 대기'
  }
}

// Counts use individual items, never a mix of sheets, exams and retry questions.
export function pastSummary(rows: Task[], family=false) {
  let tasks = 0, exams = 0, mistakes = 0, waiting = 0, missing = 0
  const counts = new Map<string,number>()
  for (const row of rows) {
    const state = family && examState(row)
    if (state) {
      counts.set(state,(counts.get(state)??0)+1)
      continue
    }
    if (row.status === 'homework') tasks += row.remaining ?? 0
    else if (row.status === 'missing') missing++
    else if (row.status === 'review' || row.status === 'unpublished' ||
      (row.status === 'input' && row.name === '단어시험')) waiting++
    else if (examState(row)) exams++
    mistakes += row.reviewLeft ?? row.review?.left ?? 0
  }
  return [tasks && '숙제 '+tasks+'개', exams && '시험 '+exams+'건',
    ...Array.from(counts,([label,n])=>label+' '+n+'건'),
    mistakes && '오답 '+mistakes+'문제', missing && '미제출 '+missing+'건', waiting && '대기 '+waiting+'건']
    .filter(Boolean).join(' · ')
}

export function needsStaffReview(label: string) {
  return ['미완료','확인 필요','미접수','선생님 확인 중'].includes(label)
}
