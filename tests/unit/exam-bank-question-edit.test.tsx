// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { QuestionEditDialog } from '@/components/exam-bank/question-edit-dialog'
import type { ExamBankQuestion } from '@/components/exam-bank/types'

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

it('preserves rich text in the question editor when saving a formatted paste', async () => {
  const question: ExamBankQuestion = {
    id: 'question', exam_bank_id: 'exam', question_number: 18, question_type: 'purpose',
    question_text: '**발문**', passage: '<u>기존 지문</u>', choices: ['선지 1', '선지 2'],
    answer: '1', raw_text: '', difficulty: null, points: null, correct_rate: null,
    choice_rates: null, explanation_intent: null, explanation_translation: null,
    explanation_solution: null, explanation_vocabulary: null,
  }
  const fetchMock = vi.fn().mockResolvedValue(Response.json({ ok: true }))
  vi.stubGlobal('fetch', fetchMock)
  const onClose = vi.fn()
  const { baseElement } = render(
    <QueryClientProvider client={new QueryClient()}>
      <QuestionEditDialog examId="exam" target={question} onClose={onClose} />
    </QueryClientProvider>,
  )

  const [stem, passage] = await waitFor(() => {
    const fields = baseElement.querySelectorAll('.tiptap')
    expect(fields).toHaveLength(2)
    return Array.from(fields)
  })
  expect(stem.querySelector('strong')?.textContent).toBe('발문')
  expect(passage.querySelector('u')?.textContent).toBe('기존 지문')

  fireEvent.paste(stem, {
    clipboardData: {
      getData: (type: string) => type === 'text/html' ? '<p><em>추가 문장</em></p>' : '추가 문장',
    },
  })
  expect(stem.querySelector('em')?.textContent).toBe('추가 문장')

  fireEvent.click(screen.getByRole('button', { name: '저장' }))
  await waitFor(() => expect(onClose).toHaveBeenCalledOnce())
  const [[url, options]] = fetchMock.mock.calls
  expect(url).toBe('/api/exam-bank/exam/questions/question')
  expect(options.method).toBe('PATCH')
  expect(JSON.parse(options.body)).toMatchObject({
    question_number: 18,
    question_text: expect.stringContaining('*추가 문장*'),
    passage: '<u>기존 지문</u>',
    choices: ['선지 1', '선지 2'],
    answer: '1',
  })
})
