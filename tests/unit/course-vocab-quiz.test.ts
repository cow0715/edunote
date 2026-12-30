import { describe, expect, it } from 'vitest'
import { gradeQuizAnswer, retryChoices, vocabMistakes, paperResult, retryRound, roundStatus, type QuizRound } from '@/lib/course-vocab-quiz'

const words = Array.from({length:30}, (_,i)=>({id:String(i), word:'word'+i, meaning:'구매하다, 구입하다'}))
const marks = (missed:number)=>words.map((w,i)=>({id:w.id, missed:i<missed}))

describe('수능반 종이시험과 오답 재시험',()=>{
  it('종이시험은 1개만 틀려도 해당 번호만 재시험에 포함한다',()=>{
    const paper=paperResult(words,marks(1))
    expect(()=>gradeQuizAnswer(paper[0],words,0,new FormData())).toThrow('첫 시험에서 틀린 번호만 선택해 주세요.')
    expect(roundStatus(paper,0)).toBe('retry')
    expect(retryRound(paper,0).map(w=>w.id)).toEqual(['0'])
    expect(roundStatus(paperResult(words,marks(0)),0)).toBe('passed')
    expect(()=>paperResult(words,marks(0).slice(1))).toThrow()
    expect(()=>paperResult([{...words[0],meaning:''}],marks(1).slice(0,1))).toThrow()
  })
  it('기존 온라인시험 90% 통과 기록을 유지한다',()=>{
    const legacy:QuizRound=words.map((w,i)=>({...w,verdict:i?'correct':'wrong'}))
    expect(roundStatus(legacy,0)).toBe('passed')
    expect(roundStatus(legacy,1)).toBe('retry')
  })
})

it('자가채점과 온라인 오답을 합치고 완료된 단어 및 확인 대기 이력을 보존한다',()=>{
  const [a,b,c] = words
  const rounds:QuizRound[] = [
    [{...a,verdict:'wrong'},{...b,verdict:'correct'},{...c,verdict:'wrong'}],
    [{...a,verdict:'correct'},{...c,verdict:'review'}],
  ]
  expect(vocabMistakes([{id:a.id,missed:true},{id:b.id,missed:true}],rounds,words)
    .map(({word,completed})=>[word,completed])).toEqual([[a.word,true],[b.word,true],[c.word,false]])
})

it('재시험은 겹치는 뜻을 제외한 보기를 유지하고 선택·미응답을 즉시 채점한다',()=>{
  const item=words[0]
  const pool=[item,{...item,id:'other',word:'buy',meaning:'구입하다'}]
  const options=retryChoices(item,pool,1)
  expect(options).toHaveLength(4)
  expect(new Set(options).size).toBe(4)
  expect(options).not.toContain('구입하다')
  expect(retryChoices(item,pool,1)).toEqual(options)
  const form=new FormData()
  for(const [i,label] of options.entries()){
    form.set('choice-'+item.id,String(i+1))
    expect(gradeQuizAnswer(item,pool,1,form)).toMatchObject({answer:label,verdict:label===item.meaning?'correct':'wrong'})
  }
  form.set('choice-'+item.id,'')
  expect(gradeQuizAnswer(item,pool,1,form).verdict).toBe('wrong')
  form.set('choice-'+item.id,'5')
  expect(()=>gradeQuizAnswer(item,pool,1,form)).toThrow()
})
