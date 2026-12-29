import type { VocabOcrExampleItem, VocabOcrExpectedItem } from '@/lib/prompts'
import { extractBlankAnswer, extractChoiceAnswerIndex, parseChoiceOptions } from '@/lib/vocab-example-blank'

type VocabWordForGrading = {
  id: string
  number: number
  english_word: string
  correct_answer: string | null
  example_sentence?: string | null
  test_word?: string | null
  test_source?: string | null
  vocab_word_variant_id?: string | null
}

export type VocabTestItemForGrading = {
  test_number: number
  sort_order: number
  prompt_source: string | null
  prompt_text: string | null
  vocab_word: VocabWordForGrading | VocabWordForGrading[] | null
  vocab_word_variant: {
    id: string
    word: string
    meaning: string | null
    relation_type: string
  } | { id: string; word: string; meaning: string | null; relation_type: string }[] | null
}

function one<T>(value: T | T[] | null | undefined): T | null {
  return Array.isArray(value) ? value[0] ?? null : value ?? null
}

export function prepareVocabPhoto(testItems: VocabTestItemForGrading[], existingVocabWords: VocabWordForGrading[] = []) {
  // 예문 파트 문항: OCR 파서에 인쇄 원문을 알려주기 위해 따로 모은다 (정답은 넣지 않음)
  const exampleItems: VocabOcrExampleItem[] = []

  const gradingWords: VocabWordForGrading[] = testItems.length > 0
    ? testItems
        .flatMap((item) => {
          const word = one(item.vocab_word)
          if (!word) return []
          const variant = one(item.vocab_word_variant)
          const source = item.prompt_source ?? 'word'

          if (source === 'example_meaning' || source === 'example' || source === 'example_choice') {
            const kind = source === 'example' ? 'blank' : source === 'example_choice' ? 'choice' : 'meaning'
            exampleItems.push({
              number: item.test_number,
              printed_sentence: item.prompt_text ?? word.example_sentence ?? '',
              kind,
            })
            // 예문뜻: 정답은 단어의 한글 뜻 / 예문빈칸: 문장 속 영어 표면형 / 예문선택: 정답 후보 단어
            let correctAnswer: string | null = word.correct_answer
            if (kind === 'blank') {
              correctAnswer = extractBlankAnswer(word.example_sentence, item.prompt_text) ?? word.english_word
            } else if (kind === 'choice') {
              const index = extractChoiceAnswerIndex(word.example_sentence, item.prompt_text)
              const options = parseChoiceOptions(item.prompt_text)
              correctAnswer = (index !== null && options ? options[index] : null) ?? word.english_word
            }
            return [{
              ...word,
              number: item.test_number,
              english_word: word.english_word,
              correct_answer: correctAnswer,
              test_word: word.english_word,
              test_source: source,
              vocab_word_variant_id: null,
            }]
          }

          return [{
            ...word,
            number: item.test_number,
            english_word: variant?.word ?? item.prompt_text ?? word.english_word,
            correct_answer: variant?.meaning ?? word.correct_answer,
            test_word: variant?.word ?? item.prompt_text ?? word.english_word,
            test_source: variant?.relation_type ?? source,
            vocab_word_variant_id: variant?.id ?? null,
          }]
        })
    : existingVocabWords

  const correctAnswerMap = new Map<number, string | null>(
    gradingWords.map((w) => [w.number, w.correct_answer ?? null])
  )

  // 시험지에 인쇄된 전체 문항 목록 — 사진 일부가 안 보여도 OCR 목록이 중간에 끊기지 않게 앵커로 준다.
  // 예문 파트 번호는 단어 대신 null (문장 원문은 exampleItems 로 따로 전달 — 정답 오염 방지)
  const exampleNumbers = new Set(exampleItems.map((item) => item.number))
  const expectedItems: VocabOcrExpectedItem[] = gradingWords
    .map((w) => ({ number: w.number, word: exampleNumbers.has(w.number) ? null : (w.test_word ?? w.english_word) }))
    .sort((a, b) => a.number - b.number)

  return {
    gradingWords,
    options: {
      correctAnswers: correctAnswerMap.size > 0 ? correctAnswerMap : undefined,
      exampleItems: exampleItems.length > 0 ? exampleItems : undefined,
      expectedItems: expectedItems.length > 0 ? expectedItems : undefined,
    },
  }
}

// OCR may skip a line. Keep it empty for review without shifting subsequent answers.
export function readPaperAnswers(
  items: { id: string; test_number: number }[],
  results: { number: number; student_answer: string | null }[],
) {
  if (!Array.isArray(results)) return null
  const remaining = new Map(items.map(item => [item.test_number, item.id]))
  const answers: Record<string,string> = {}
  for (const row of results) {
    const id = remaining.get(row?.number)
    if (!id || (row.student_answer != null && typeof row.student_answer !== 'string')) return null
    remaining.delete(row.number)
    const answer = row.student_answer?.trim()
    if (answer && answer.length <= 200) answers[id] = answer
  }
  return Object.keys(answers).length ? answers : null
}
