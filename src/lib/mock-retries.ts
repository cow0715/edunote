import { gradeCourseAttempt, type CourseItem } from './course-exam'

export type MockRound={originalRemaining?:number[];answers:number[]; remaining:number[]; submittedAt:string}

export function pendingMock(items:CourseItem[],answers:number[],rounds:MockRound[]){
  return rounds.at(-1)?.remaining ?? gradeCourseAttempt(items,answers).wrong.map(q=>q.number)
}

// Keep the original grade visible while showing only the outstanding work to staff.
export function mockRetryProgress(wrong: { number: number }[], rounds: MockRound[] = []) {
  if (!wrong.length) return null
  const remaining = rounds.at(-1)?.remaining ?? wrong.map(item => item.number)
  const label = reviewLabel(wrong.length, remaining.length)
  return { label, remaining }
}

export function reviewLabel(total:number, left:number){
  if (!total) return '오답 없음'
  const done = Math.max(0,Math.min(total,total-left))
  return '오답 복습률 '+Math.round(done*100/total)+'% · '+done+'/'+total
}

export function practiceRound(items:CourseItem[], answers:number[], rounds:MockRound[], seat:number, pick:number):MockRound|null {
  const pending=pendingMock(items,answers,rounds)
  if (!pending.includes(seat) || items[seat-1]?.answer!==pick) return null
  return {answers:[pick], remaining:pending.filter(n=>n!==seat), submittedAt:new Date().toISOString()}
}

export function nextMockRound(items:CourseItem[],answers:number[],rounds:MockRound[],form:FormData):MockRound {
  const numbers=pendingMock(items,answers,rounds)
  if(!numbers.length || form.get('revision')!==String(rounds.length))
    throw new Error('이미 처리된 회차입니다. 새로고침해 주세요.')
  const selected=numbers.map(n=>{
    const values=form.getAll('pick'+n)
    if(values.length!==1||!(/^[1-5]$/).test(String(values[0]))) throw new Error(n+'번 답을 선택해 주세요.')
    return Number(values[0])
  })
  return {answers:selected,remaining:numbers.filter((n,i)=>items[n-1].answer!==selected[i]),submittedAt:new Date().toISOString()}
}
