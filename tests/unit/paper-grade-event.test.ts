import {beforeEach,expect,it,vi} from 'vitest'
import {gradePaper} from '@/app/course/grade-paper'

const mocks=vi.hoisted(()=>({evaluate:vi.fn(),notify:vi.fn(),save:vi.fn()}))
vi.mock('server-only',()=>({}))
vi.mock('@/lib/llm/vocab',()=>({gradeVocabResponses:mocks.evaluate}))
vi.mock('@/lib/vocab-photo',()=>({prepareVocabPhoto:()=>({gradingWords:[{english_word:'day'}],options:{correctAnswers:new Map([[1,'날']])}})}))
vi.mock('@/lib/services/learning-grade',()=>({savePaper:mocks.save}))
vi.mock('@/app/course/vocab-quiz',()=>({notifyVocabRetry:mocks.notify}))
vi.mock('@/lib/supabase/service',()=>({createServiceClient:()=>({
  from:()=>({
    select(){return this},eq(){return this},async maybeSingle(){return {data:null}},
    async single(){return {data:{item_count:1,vocab_test_item:[{id:'a',test_number:1,vocab_word:{english_word:'day',correct_answer:'날'}}]}}},
  }),
})}))
function submit(){
  const form=new FormData()
  form.set('itemIds','a')
  form.set('answer-a','밤')
  return gradePaper(form,'student','week','test')
}
beforeEach(()=>{
  vi.resetAllMocks()
  mocks.evaluate.mockResolvedValue([{number:1,is_correct:false}])
  mocks.save.mockResolvedValue({error:null})
})
it('requests a retry only for a committed failing paper, never a pass or duplicate',async()=>{
  mocks.evaluate.mockResolvedValueOnce([{number:1,is_correct:true}])
  await submit()
  mocks.save.mockResolvedValueOnce({error:{code:'23505'}})
  await expect(submit()).rejects.toThrow(/이미 채점/)
  expect(mocks.notify).not.toHaveBeenCalled()
  await submit()
  expect(mocks.notify).toHaveBeenCalledExactlyOnceWith('test','student')
})
it('allows resubmission after grading and storage failures without early delivery',async()=>{
  mocks.evaluate.mockRejectedValueOnce(Error())
  await expect(submit()).rejects.toThrow(/채점/)
  expect(mocks.save).not.toHaveBeenCalled()
  mocks.save.mockRejectedValueOnce(Error())
  await expect(submit()).rejects.toThrow()
  expect(mocks.notify).not.toHaveBeenCalled()
  await submit()
  expect(mocks.notify).toHaveBeenCalledTimes(1)
})
