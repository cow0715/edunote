// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'
import { VocabHistory } from '@/components/course/vocab-history'
import type { QuizRound } from '@/lib/course-vocab-quiz'

afterEach(cleanup)
const word={id:'a',word:'apple',meaning:'사과'}
const wrong:QuizRound=[{...word,verdict:'wrong'}]
const paper:QuizRound=[{...word,paper:true,verdict:'wrong'}]
function show(rounds:QuizRound[]){
  render(<VocabHistory entries={[{id:'t',title:'주간 단어',week:1,marks:[{id:'a',missed:true}],rounds,mistakes:[]}]}/>)
}
it('keeps the original mark and collapses repeated attempts into one history',()=>{
  show([paper,wrong,wrong])
  screen.getByText('0 / 1')
  screen.getByText('3차 재시험 대기')
  screen.getByText('남은 오답 1개')
  const summary=screen.getByText('응시 기록 보기 · 3회')
  expect(summary.closest('details')?.open).toBe(false)
  fireEvent.click(summary)
  expect(summary.closest('details')?.open).toBe(true)
  screen.getByText('2차 재시험')
})
it('keeps a passed retry distinct from the original result',()=>{
  show([paper,wrong,[{...word,verdict:'correct'}]])
  screen.getByText('0 / 1')
  screen.getByText('2차 재시험 통과')
  expect(screen.queryByText(/남은 오답/)).toBeNull()
})
