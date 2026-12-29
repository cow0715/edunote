import { describe, expect, it } from 'vitest'
import { readPaperAnswers, prepareVocabPhoto } from '../../src/lib/vocab-photo'

describe('종이 단어시험 사진 채점', () => {
  const items = [{id:'a',test_number:1},{id:'b',test_number:2}]
  const right = {number:1,is_correct:true,student_answer:'바다'}
  const blank = {number:2,is_correct:false,student_answer:null}

  it('문항 번호로 답안을 연결하고 빠진 줄은 비워 둔다', () => {
    expect(readPaperAnswers(items,[blank,right])).toEqual({a:'바다'})
    expect(readPaperAnswers(items,[{...right,number:2}])).toEqual({b:'바다'})
  })

  it('중복 번호, 다른 번호와 빈 사진을 거부한다', () => {
    for (const results of [[right,right],[right,{...blank,number:3}],[blank]]) {
      expect(readPaperAnswers(items,results)).toBeNull()
    }
  })

  it('변형 단어와 예문 뜻의 인쇄 정보와 정답을 분리한다', () => {
    const item = {test_number:2, sort_order:2, prompt_source:'example_meaning',prompt_text:'The sea is blue.',
      vocab_word:{id:'w',number:7,english_word:'sea',correct_answer:'바다'},vocab_word_variant:null}
    const {options} = prepareVocabPhoto([item,{...item,test_number:1,prompt_source:'word',
      vocab_word_variant:{id:'v',word:'ocean',meaning:'대양',relation_type:'synonym'}}])
    expect(options.expectedItems).toEqual([{number:1,word:'ocean'},{number:2,word:null}])
    expect(options.correctAnswers).toEqual(new Map([[1,'대양'],[2,'바다']]))
    expect(options.exampleItems?.[0].printed_sentence).toBe('The sea is blue.')
  })
})
