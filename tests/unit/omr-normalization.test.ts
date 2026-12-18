import { expect, it } from 'vitest'
import { normalizeOmrPageResult, type ExamOmrPageResult } from '@/lib/llm/mock-exam'

it('keeps explicit blanks and numeric strings but flags missing, duplicate and invalid OMR marks', () => {
  const questions = Array.from({ length: 8 }, (_, i) => ({
    question_number: i + 1, sub_label: null, question_style: 'objective' as const,
  }))
  const answers = ['3', null, 2, 1.5, true, [3], 6].map((student_answer, i) =>
    ({ question_number: i + 1, student_answer }))
  answers.push({ question_number: 3, student_answer: 4 }, { question_number: 3, student_answer: 2 })
  const page = normalizeOmrPageResult({ answers, warnings: ['scan'] } as Partial<ExamOmrPageResult>, questions, 1)
  expect(page.answers.map(a => a.student_answer)).toEqual([3, null, null, null, null, null, null, null])
  expect(page.warnings[0]).toBe('scan')
  expect(page.warnings[1].match(/\d+/g)?.sort()).toEqual(['3', '4', '5', '6', '7', '8'])
})
