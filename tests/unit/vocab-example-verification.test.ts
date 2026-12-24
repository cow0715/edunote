import { beforeEach, describe, expect, it, vi } from 'vitest'
import { canUseExamExample, needsExampleReview, REJECTED_EXAMPLE, VERIFIED_EXAMPLE } from '@/lib/vocab-examples'

const model = vi.hoisted(() => vi.fn())
vi.mock('@/lib/llm/client', async importOriginal => ({
  ...await importOriginal<typeof import('@/lib/llm/client')>(),
  callLlmText: model,
}))

import { generateVocabExamples } from '@/lib/llm/vocab'

const target = {
  id:'bear', english_word:'bear', part_of_speech:'n.', correct_answer:'곰',
  example_sentence:null, example_translation:null, example_distractor:null,
}

describe('vocabulary example sense verification', () => {
  beforeEach(() => model.mockReset())

  it('passes the source sense to generation and rejects a verb for the noun meaning', async () => {
    model.mockResolvedValueOnce(JSON.stringify([{ idx:0,sentence:'They bear the cost.',translation:'그들이 비용을 부담한다.' }]))
      .mockResolvedValueOnce('[{"idx":0,"matches":false}]')
    expect(await generateVocabExamples([target])).toEqual([{ id:'bear', example:null }])
    expect(model.mock.calls[0][0].content).toContain('"pos":"n.","meaning":"곰"')
    expect(model.mock.calls[1][0]).toMatchObject({ task:'vocab.verifyExamples' })
    expect(model.mock.calls[1][0].content).toContain('They bear the cost.')
  })

  it('reviews a legacy example in place and skips words missing a source sense', async () => {
    model.mockResolvedValueOnce('[{"idx":0,"matches":true}]')
    const sentence = 'A bear walked across the clearing.'
    const result = await generateVocabExamples([{ ...target, example_sentence:sentence }, { ...target, id:'skip', part_of_speech:null }])
    expect(model).toHaveBeenCalledTimes(1)
    expect(result).toMatchObject([{ id:'bear', example:{ sentence } }])
    expect(needsExampleReview({ ...target, example_sentence:sentence, example_source:'teacher_ai' })).toBe(true)
    expect(canUseExamExample({ ...target, example_sentence:sentence, example_source:REJECTED_EXAMPLE })).toBe(false)
    expect(canUseExamExample({ ...target, example_sentence:sentence, example_source:VERIFIED_EXAMPLE })).toBe(true)
  })
})
