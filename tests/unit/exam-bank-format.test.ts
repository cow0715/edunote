import { describe, expect, it } from 'vitest'
import { formatBankChoice, formatBankPassage, formatBankQuestion, formatBankExplanation } from '@/lib/exam-bank-format'
import { buildQuestionCopyText, buildQuestionCopyHtml, buildExplanationCopyText, buildExplanationCopyHtml } from '@/components/exam-bank/markdown'
import type { ExamBankQuestion } from '@/components/exam-bank/types'

function question(number = 21): ExamBankQuestion {
  return {
    id: 'q', exam_bank_id: 'e', question_number: number, question_type: 'title',
    question_text: '발문\n\n주어진 문장', passage: 'First line\ncontinued.\n\nSecond paragraph.',
    choices: ['①\nchoice\ntext', '②\\nother'], answer: '①', raw_text: '',
    difficulty: null, points: null, correct_rate: null, choice_rates: null,
    explanation_intent: '의도', explanation_translation: '첫 줄\n이어서.\n\n둘째 단락.',
    explanation_solution: '①\n정답 근거\n\n②\n오답 근거', explanation_vocabulary: 'word 뜻\nterm 의미',
  }
}

describe('bank presentation without changing stored content', () => {
  it('joins real and escaped choice wraps', () => {
    expect(formatBankChoice('①\r\n내용\n이어서')).toBe('① 내용 이어서')
    expect(formatBankChoice('②\\n내용')).toBe('② 내용')
  })
  it('unwraps ordinary prose but keeps footnotes and labeled blocks', () => {
    expect(formatBankPassage('A\n\nB\n* word: 뜻')).toBe('A B\n\n* word: 뜻')
    expect(formatBankPassage('(A) First\nwrap\n\n(B) Second')).toBe('(A) First wrap\n\n(B) Second')
  })
  it('preserves the two-paragraph shared passage and translation for 41 and 42', () => {
    for (const n of [41, 42]) {
      const q = formatBankQuestion(question(n))
      expect(q.passage).toBe('First line continued.\n\nSecond paragraph.')
      expect(q.explanation_translation).toBe('첫 줄 이어서.\n\n둘째 단락.')
    }
    expect(formatBankPassage('One\ncontinuous paragraph', true)).toBe('One continuous paragraph')
  })
  it('keeps source data immutable and retains the given sentence block', () => {
    const raw = question(), snapshot = JSON.stringify(raw)
    expect(formatBankQuestion(raw).passage).toBe('First line continued. Second paragraph.')
    expect(formatBankQuestion(raw).question_text).toBe(raw.question_text)
    expect(JSON.stringify(raw)).toBe(snapshot)
  })
  it('uses the same choice and paragraph rules in plain and rich copy', () => {
    const raw = question(41)
    expect(buildQuestionCopyText(raw, '시험')).toContain('① choice text\n② other')
    expect(buildQuestionCopyHtml(raw, '시험')).toContain('① choice text</p><p>② other')
    expect(buildQuestionCopyHtml(raw, '시험')).toContain('continued.</p><p>Second')
    expect(buildExplanationCopyText(raw, '시험')).toContain('① 정답 근거')
    expect(buildExplanationCopyHtml(raw, '시험')).toContain('① 정답 근거')
    expect(buildExplanationCopyHtml(raw, '시험')).toContain('첫 줄<br>이어서.</p><p>둘째 단락.')
  })
  it('renders escaped breaks and AI section labels in plain and rich copies', () => {
    const raw = { ...question(), explanation_solution: '근거\\n\\n[AI 보완 풀이] 추가 근거' }
    expect(buildExplanationCopyText(raw, '시험')).toContain('근거\n\n[AI 보완 풀이] 추가 근거')
    expect(buildExplanationCopyHtml(raw, '시험')).toContain('<strong>AI 보완 풀이</strong>')
    expect(raw.explanation_solution).toContain('[AI 보완 풀이]')
  })
  it('preserves numbered reasoning and markup', () => {
    expect(formatBankExplanation('①\n<u>근거</u>')).toBe('① <u>근거</u>')
    expect(formatBankExplanation('긴 근거 문장이 이십 글자를 충분히 넘어가는 첫 번째 설명입니다.\n② 다음 설명'))
      .toContain('\n② 다음 설명')
    expect(formatBankExplanation('짧은 줄\n이어서')).toBe('짧은 줄 이어서')
    expect(formatBankExplanation('word 뜻\nterm 의미', true)).toBe('word 뜻\nterm 의미')
    const once = formatBankQuestion({ ...question(41), explanation_solution: '원문. [AI 보완 풀이] 추가 근거.' })
    expect(formatBankQuestion(once)).toEqual(once)
  })
})
