// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'
import type { ComponentProps } from 'react'
import { VocabTab } from '@/app/share/[token]/tabs/vocab-tab'
import { VocabResult } from '@/components/course/vocab-result'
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
  const summary=screen.getByText('응시 기록 · 3회')
  expect(summary.closest('details')?.open).toBe(false)
  fireEvent.click(summary)
  expect(summary.closest('details')?.open).toBe(true)
  screen.getByText('2차 재시험')
})
it('기존 온라인 확인시험 통과를 첫 시험 통과와 구분한다',()=>{
  show([[{...word,verdict:'correct'}]])
  screen.getByText('0 / 1')
  screen.getByText('온라인 확인시험 통과')
  screen.getByText('1 / 1개 정답')
  expect(screen.queryByText('첫 시험 통과')).toBeNull()
})
it('keeps a passed retry distinct from the original result',()=>{
  show([paper,wrong,[{...word,verdict:'correct'}]])
  screen.getByText('0 / 1')
  screen.getByText('2차 재시험 통과')
  expect(screen.queryByText(/남은 오답/)).toBeNull()
})

it('재시험 결과에서 내 답과 정답을 대조하고 맞힌 단어는 접는다',()=>{
  render(<VocabResult title="1차 재시험" passed={false} correct={1} total={2}
    wrong={[{...word,answer:'배'}]} right={[{word:'orange',meaning:'오렌지'}]}/>)
  screen.getByText('배')
  screen.getByText('사과')
  expect(screen.getByText('오렌지').closest('details')?.open).toBe(false)
})
it('학생은 예문과 온라인 답안을 보고, 보호자 이력에는 공개된 단어명과 상태만 남는다',()=>{
  const entry={id:'test',title:'단어',week:1,marks:[{id:'a',missed:true}],rounds:[paper, [{...word,answer:'배',verdict:'wrong' as const}]],
    mistakes:[{...word,completed:false,extras:{example_sentence:'An apple.',synonyms:['과일']}}]}
  const {rerender}=render(<VocabHistory entries={[{...entry,rounds:[paper]}]} notes/>)
  expect(screen.queryByText('미응답')).toBeNull()
  rerender(<VocabHistory entries={[entry]} notes/>)
  screen.getByText('배')
  expect(screen.getByText('An apple.').closest('details')?.open).toBe(false)
  rerender(<VocabHistory entries={[{...entry,showWords:true}]}/>)
  expect(screen.getByText('apple').closest('details')).toBe(screen.getByText('1차 재시험').closest('details'))
  expect(screen.getByText('apple').closest('details')?.open).toBe(false)
  expect(screen.queryByText('배')).toBeNull()
  expect(screen.queryByText('사과')).toBeNull()
  rerender(<VocabHistory entries={[{...entry,showWords:false}]}/>)
  expect(screen.queryByText('apple')).toBeNull()
})

it('종이시험 오답을 단어 ID별로 표시하고 재시험을 통과한 단어는 남은 목록에서 뺀다',()=>{
  const week={id:'week',week_number:1}
  const words=['a','b','c'].map(id=>({id,english_word:id,correct_answer:'뜻'}))
  const model={vocabStudyGroups:[{week,words}],vocabStudyItems:words.map(word=>({week,word,wrongAnswer:null})),
    vocabWeekOptions:[],vocabPassageOptions:[],vocabPosOptions:[]} as unknown as ComponentProps<typeof VocabTab>['model']
  const tab=(studyMode:'wrong_only'|'retake_pending')=><VocabTab model={model} reviewByWord={{a:true,b:false}}
    onResetFilters={()=>{}} onFilterChange={()=>{}}
    filter={{studyMode,viewMode:'weekly',lookupOpen:false,search:'',week:'all',passage:'all',pos:'all',wrong:'all',example:'all'}}/>
  const {rerender}=render(tab('wrong_only'))
  screen.getByText('2/3개 표시')
  rerender(tab('retake_pending'))
  screen.getByText('1/3개 표시')
  expect(screen.queryByText('미작성만')).toBeNull()
})
