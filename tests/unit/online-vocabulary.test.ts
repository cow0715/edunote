import { describe, it, expect } from 'vitest'
import { answerList, conflicts, displayed, instant, problem, type Item } from '../../src/app/course/online/model'

const example:Item={id:'1',prompt:'The (novel) was published.',source:'example_meaning',word:'novel',answer:'소설',original:'참신한',options:[],why:'',issue:'',retryWord:'novel',retryMeaning:'소설'}
describe('온라인 단어시험',()=>{
  it('문맥에서 교정한 정답에만 즉시 점수를 주고 다른 뜻은 판정에 넘긴다',()=>{
    expect(instant(example,' 소설 ')).toBe(true)
    expect(instant(example,'참신한')).toBeNull()
    expect(instant(example,'  ')).toBe(false)
  })
  it('철자형 빈칸은 자체 판정한다',()=>{
    const q={...example,source:'example',answer:'Attached'}
    expect(instant(q,' attached ')).toBe(true)
    expect(instant(q,'attach')).toBe(false)
  })
  it('보기 번호만 받고 서버의 확정된 정답을 사용한다',()=>{
    const q={...example,options:['연설','수필','소설','노래','신문']}
    expect(answerList([q],['소설'])).toBe(false)
    expect(answerList([q],['03'])).toBe(false)
    expect(answerList([q],['6'])).toBe(false)
    expect(answerList([q],[])).toBe(false)
    expect(answerList([q],['3'])).toBe(true)
    expect(displayed(q,'3')).toBe('소설')
    expect(instant(q,'3')).toBe(true)
    expect(instant(q,'2')).toBe(false)
    expect(problem(q,'choice')).toBe('')
    expect(problem({...q,options:[...q.options.slice(0,4),' 소설 ']},'choice')).toBeTruthy()
    expect(problem({...q,issue:'다의어 확인'},'choice')).toBeTruthy()
  })
  it('같은 어근의 문항 번호를 묶는다',()=>{
    expect(conflicts([{word:'emerge'},{word:'property'},{word:'Emergence'}])).toEqual([[1,3]])
  })
})
