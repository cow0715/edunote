import { randomUUID } from 'node:crypto'
import { sql } from 'drizzle-orm'
import { captureWeekVersion, saveWeekPlan } from '@/lib/services/week-save'
import { insertRows, updateRows, deleteRows, type Statement } from '@/lib/db/statements'
import { saveErrorResponse, SaveError } from '@/lib/db/errors'
import { getAuth, getTeacherId, assertWeekOwner, err, ok, type SupabaseServerClient } from '@/lib/api'
import { gradeVocabItems } from '@/lib/anthropic'
import { reportOperationalFailure } from '@/lib/report-operational-failure'

export const maxDuration = 60

type VocabWordInput = {
  number: number
  passage_label?: string | null
  english_word: string
  part_of_speech?: string | null
  correct_answer: string | null
  synonyms?: string[] | null
  antonyms?: string[] | null
  derivatives?: string | null
  source_row_index?: number | null
  variants?: VocabVariantInput[] | null
}

type VocabVariantInput = {
  word: string
  part_of_speech?: string | null
  meaning?: string | null
  relation_type?: 'original' | 'synonym' | 'derivative' | 'antonym'
  usage_note?: string | null
  excluded_meanings?: string[] | null
  raw_text?: string | null
  exam_enabled?: boolean | null
  needs_review?: boolean | null
  confidence?: number | null
  sort_order?: number | null
}

type OldWordRow = {
  id: string
  number: number
  english_word: string
  part_of_speech: string | null
  correct_answer: string | null
  example_sentence: string | null
  example_distractor?: string | null
  example_translation: string | null
  example_source: string | null
}

type OldTestRow = {
  id: string
  title: string
  is_active: boolean
  item_count: number
}

type OldTestItemRow = {
  vocab_test_id: string
  test_number: number
  sort_order: number
  prompt_source: string | null
  prompt_text: string | null
  vocab_word_id: string
}

function fallbackVariants(word: VocabWordInput): VocabVariantInput[] {
  return [{
    word: word.english_word,
    part_of_speech: word.part_of_speech ?? null,
    meaning: word.correct_answer ?? null,
    relation_type: 'original',
    raw_text: word.english_word,
    exam_enabled: true,
    needs_review: !word.correct_answer,
    confidence: word.correct_answer ? 0.95 : null,
    sort_order: 1,
  }]
}

function cleanVariants(word: VocabWordInput) {
  const variants = (word.variants?.length ? word.variants : fallbackVariants(word))
    .map((variant, index) => ({
      word: variant.word?.trim(),
      part_of_speech: variant.part_of_speech?.trim() || null,
      meaning: variant.meaning?.trim() || null,
      relation_type: variant.relation_type ?? 'original',
      usage_note: variant.usage_note?.trim() || null,
      excluded_meanings: Array.isArray(variant.excluded_meanings) ? variant.excluded_meanings.filter(Boolean) : [],
      raw_text: variant.raw_text?.trim() || null,
      exam_enabled: variant.exam_enabled ?? true,
      needs_review: variant.needs_review ?? !variant.meaning,
      confidence: typeof variant.confidence === 'number' ? variant.confidence : null,
      sort_order: variant.sort_order ?? index + 1,
    }))
    .filter((variant) => variant.word)

  return variants.length > 0 ? variants : fallbackVariants(word)
}

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { supabase, user } = await getAuth()
  const { id: weekId } = await params
  if (!user) return err('인증 필요', 401)
  const teacherId = await getTeacherId(supabase, user.id)
  if (!teacherId) return err('강사 정보 없음', 404)
  if (!await assertWeekOwner(supabase, weekId, teacherId)) return err('접근 권한 없음', 403)

  const { data, error } = await supabase
    .from('vocab_word')
    .select('id, number, passage_label, english_word, part_of_speech, correct_answer, synonyms, antonyms, derivatives, source_row_index, example_sentence, example_translation, example_distractor, example_source')
    .eq('week_id', weekId)
    .order('number')

  if (error) return err(error.message, 500)

  const wordRows = data ?? []
  const wordIds = wordRows.map((word) => word.id)
  // Large in-filters exceed request-header/URL limits for real weekly word banks.
  const variantBatches = await Promise.all(Array.from({ length: Math.ceil(wordIds.length / 50) }, (_, index) =>
    supabase.from('vocab_word_variant')
      .select('id, vocab_word_id, word, part_of_speech, meaning, relation_type, usage_note, excluded_meanings, raw_text, exam_enabled, needs_review, confidence, sort_order')
      .in('vocab_word_id', wordIds.slice(index * 50, (index + 1) * 50))
      .order('sort_order')
  ))
  const variantError = variantBatches.find(batch => batch.error)?.error
  if (variantError) return err(variantError.message, 500)
  const variants = variantBatches.flatMap(batch => batch.data ?? [])

  const variantsByWordId = new Map<string, typeof variants>()
  for (const variant of variants ?? []) {
    const list = variantsByWordId.get(variant.vocab_word_id) ?? []
    list.push(variant)
    variantsByWordId.set(variant.vocab_word_id, list)
  }

  return ok(wordRows.map((word) => ({ ...word, variants: variantsByWordId.get(word.id) ?? [] })))
}

export async function POST(request: Request, args: { params: Promise<{ id: string }> }) {
  try { return await handlePost(request, args) } catch (error) { return saveErrorResponse(error) }
}

async function handlePost(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { supabase, user } = await getAuth()
  const { id: weekId } = await params
  if (!user) return err('인증 필요', 401)
  const teacherId = await getTeacherId(supabase, user.id)
  if (!teacherId) return err('강사 정보 없음', 404)
  if (!await assertWeekOwner(supabase, weekId, teacherId)) return err('접근 권한 없음', 403)

  const { words, sourceType, sourceFileName } = await request.json() as {
    words?: VocabWordInput[]
    sourceType?: 'xlsx' | 'legacy_ai'
    sourceFileName?: string | null
  }
  if (!Array.isArray(words) || !words.length) return err('단어 없음')

  try {
    return await saveWords(supabase, user.id, weekId, words, sourceType, sourceFileName)
  } catch (error) {
    const response = saveErrorResponse(error)
    if (response.status >= 500 && (sourceType === 'xlsx' || sourceType === 'legacy_ai')) {
      reportOperationalFailure('vocab-upload', 'words-write')
    }
    return response
  }
}

async function saveWords(
  supabase: SupabaseServerClient, authId: string, weekId: string, words: VocabWordInput[],
  sourceType?: 'xlsx' | 'legacy_ai', sourceFileName?: string | null,
) {
  const isSourceUpload = !!sourceType

  const version = await captureWeekVersion(authId, weekId)
  const statements: Statement[] = []
  // ── 1. 기존 vocab_word ID 조회 ────────────────────────────────────────
  const { data: oldWords, error: oldWordsError } = await supabase
    .from('vocab_word')
    .select('id, number, english_word, part_of_speech, correct_answer, example_sentence, example_translation, example_distractor, example_source')
    .eq('week_id', weekId)

  if (oldWordsError) throw new SaveError('기존 단어 조회 실패', 503)
  const oldRows = (oldWords ?? []) as OldWordRow[]

  const oldWordIds = oldRows.map((w) => w.id)
  const oldWordById = new Map(oldRows.map((w) => [w.id, w]))
  const { data: oldTests, error: oldTestsError } = await supabase
    .from('vocab_test')
    .select('id, title, is_active, item_count')
    .eq('week_id', weekId)
  const { data: oldTestItems, error: oldTestItemsError } = oldWordIds.length > 0
    ? await supabase
        .from('vocab_test_item')
        .select('vocab_test_id, test_number, sort_order, prompt_source, prompt_text, vocab_word_id')
        .in('vocab_word_id', oldWordIds)
    : { data: [], error: null }
  if (oldTestsError || oldTestItemsError) throw new SaveError('기존 시험지 조회 실패', 503)
  const testItemsToRestore = ((oldTestItems ?? []) as OldTestItemRow[])
    .map((item) => {
      const word = oldWordById.get(item.vocab_word_id)
      if (!word) return null
      return {
        vocab_test_id: item.vocab_test_id,
        test_number: item.test_number,
        sort_order: item.sort_order,
        prompt_source: item.prompt_source,
        prompt_text: item.prompt_text,
        stableKey: `${word.number}::${word.english_word.trim().toLowerCase()}`,
      }
    })
    .filter((item): item is NonNullable<typeof item> => item !== null)

  // ── 2. 학생 답안 백업 (기존 단어가 있을 때만) ──────────────────────────
  type AnswerBackup = {
    week_score_id: string
    test_number: number | null
    number: number
    english_word: string
    stableKey: string
    student_answer: string | null
    is_correct: boolean
    teacher_locked: boolean
    retake_answer: string | null
    retake_is_correct: boolean | null
  }
  let backup: AnswerBackup[] = []

  if (!isSourceUpload && oldWordIds.length > 0) {
    const { data: answerRows, error: answerRowsError } = await supabase
      .from('student_vocab_answer')
      .select('week_score_id, vocab_word_id, test_number, student_answer, is_correct, teacher_locked, retake_answer, retake_is_correct')
      .in('vocab_word_id', oldWordIds)

    if (answerRowsError) throw new SaveError('기존 답안 조회 실패', 503)
    if (answerRows && answerRows.length > 0) {
      const oldWordMap = new Map(oldRows.map((w) => [w.id, w]))
      backup = answerRows
        .map((a) => {
          const word = oldWordMap.get(a.vocab_word_id)
          if (!word) return null
          return {
            week_score_id: a.week_score_id,
            test_number: a.test_number ?? null,
            number: word.number,
            english_word: word.english_word,
            stableKey: `${word.number}::${word.english_word.trim().toLowerCase()}`,
            student_answer: a.student_answer,
            is_correct: a.is_correct,
            teacher_locked: a.teacher_locked ?? false,
            retake_answer: a.retake_answer ?? null,
            retake_is_correct: a.retake_is_correct ?? null,
          }
        })
        .filter((x): x is AnswerBackup => x !== null)
    }
  }

  // ── 3. 기존 vocab_word 전체 삭제 (cascade → student_vocab_answer 삭제) ──
  if (oldWordIds.length > 0) {
    statements.push(deleteRows('vocab_word', sql`week_id=${weekId}::uuid`))
  }

  // ── 4. 새 vocab_word insert ───────────────────────────────────────────
  const shouldPreserveExistingExamples = !sourceType
  const oldWordByStableKey = new Map(oldRows.map((w) => [`${w.number}::${w.english_word.trim().toLowerCase()}`, w]))

  const newWords = words.map((w) => {
        const oldWord = oldWordByStableKey.get(`${w.number}::${w.english_word.trim().toLowerCase()}`)
        return {
          id: randomUUID(),
          week_id: weekId,
          number: w.number,
          passage_label: w.passage_label ?? null,
          english_word: w.english_word,
          part_of_speech: w.part_of_speech ?? null,
          correct_answer: w.correct_answer ?? null,
          synonyms: w.synonyms ?? [],
          antonyms: w.antonyms ?? [],
          derivatives: w.derivatives ?? null,
          source_row_index: w.source_row_index ?? null,
          example_sentence: shouldPreserveExistingExamples ? oldWord?.example_sentence ?? null : null,
          example_distractor: shouldPreserveExistingExamples ? oldWord?.example_distractor ?? null : null,
          example_translation: shouldPreserveExistingExamples ? oldWord?.example_translation ?? null : null,
          example_source: shouldPreserveExistingExamples &&
            oldWord?.part_of_speech === (w.part_of_speech ?? null) &&
            oldWord?.correct_answer === (w.correct_answer ?? null) ? oldWord?.example_source ?? null : null,
        }
      })
  statements.push(...insertRows('vocab_word', newWords))
  const newWordByStableKey = new Map(newWords.map((w) => [`${w.number}::${w.english_word.trim().toLowerCase()}`, w]))

  const insertedWordByStableKey = new Map(newWords.map((w) => [`${w.number}::${w.english_word.trim().toLowerCase()}`, w]))
  const variantRows = words.flatMap((word) => {
    const inserted = insertedWordByStableKey.get(`${word.number}::${word.english_word.trim().toLowerCase()}`)
    if (!inserted) return []
    return cleanVariants(word).map((variant) => ({
      vocab_word_id: inserted.id,
      word: variant.word,
      part_of_speech: variant.part_of_speech,
      meaning: variant.meaning,
      relation_type: variant.relation_type,
      usage_note: variant.usage_note,
      excluded_meanings: variant.excluded_meanings,
      raw_text: variant.raw_text,
      exam_enabled: variant.exam_enabled,
      needs_review: variant.needs_review,
      confidence: variant.confidence,
      sort_order: variant.sort_order,
    }))
  })
  statements.push(...insertRows('vocab_word_variant', variantRows))

  // 업로드/수정으로 vocab_word id가 바뀌므로 시험지 문항 FK를 복구하거나 새 원본 업로드 시 초기화
  if (isSourceUpload) {
    statements.push(deleteRows('vocab_test', sql`week_id=${weekId}::uuid`))
  } else if ((oldTests ?? []).length > 0 && testItemsToRestore.length > 0) {
    const restoredItems = testItemsToRestore
      .map((item) => {
        const newWord = newWordByStableKey.get(item.stableKey)
        if (!newWord) return null
        return {
          vocab_test_id: item.vocab_test_id,
          vocab_word_id: newWord.id,
          test_number: item.test_number,
          sort_order: item.sort_order,
          prompt_source: item.prompt_source ?? 'word',
          prompt_text: item.prompt_text,
        }
      })
      .filter((item): item is NonNullable<typeof item> => item !== null)
    if (restoredItems.length > 0) {
      statements.push(...insertRows('vocab_test_item', restoredItems))
      const countByTestId = new Map<string, number>()
      restoredItems.forEach((item) => countByTestId.set(item.vocab_test_id, (countByTestId.get(item.vocab_test_id) ?? 0) + 1))
      for (const [testId, count] of countByTestId.entries()) {
        statements.push(updateRows('vocab_test', { item_count: count, updated_at: new Date().toISOString() }, sql`id=${testId}::uuid`, true))
      }
    }
  }

  // ── 5. 백업된 답안 재채점 후 재삽입 ──────────────────────────────────
  const { data: promptRow } = await supabase.from('prompts').select('content').eq('key', 'vocab_grading_rules').maybeSingle()
  const customRules = promptRow?.content ?? undefined

  if (!isSourceUpload && backup.length > 0 && newWords) {
    const newWordByStableKey = new Map(newWords.map((w) => [`${w.number}::${w.english_word.trim().toLowerCase()}`, w]))

    // week_score_id 기준으로 그룹핑
    const byScore = new Map<string, AnswerBackup[]>()
    for (const a of backup) {
      if (!byScore.has(a.week_score_id)) byScore.set(a.week_score_id, [])
      byScore.get(a.week_score_id)!.push(a)
    }

    for (const [weekScoreId, answers] of byScore) {
      // teacher_locked 답안은 AI 채점 없이 기존 is_correct 유지
      const unlocked = answers.filter((a) => !a.teacher_locked)

      // unlocked 답안만 AI 재채점
      const itemsToGrade = unlocked
        .map((a) => {
          const newWord = newWordByStableKey.get(a.stableKey)
          if (!newWord) return null
          return {
            number: newWord.number,
            english_word: newWord.english_word,
            student_answer: a.student_answer,
            correct_answer: newWord.correct_answer ?? null,
          }
        })
        .filter((x): x is NonNullable<typeof x> => x !== null)

      let regradedMap = new Map<number, boolean>()
      if (itemsToGrade.length > 0) {
        try {
          const regraded = await gradeVocabItems(itemsToGrade, customRules)
          regradedMap = new Map(regraded.map((r) => [r.number, r.is_correct]))
        } catch (e) {
          console.error('[vocab-words] 재채점 실패', e)
          // 재채점 실패 시 기존 is_correct 유지
          for (const a of unlocked) regradedMap.set(a.number, a.is_correct)
        }
      }

      // student_vocab_answer 재삽입
      const toInsert = answers
        .map((a) => {
          const newWord = newWordByStableKey.get(a.stableKey)
          if (!newWord) return null // 새 파일에 없는 번호는 버림
          const isCorrect = a.teacher_locked
            ? a.is_correct
            : (regradedMap.get(a.number) ?? a.is_correct)
          return {
            week_score_id: weekScoreId,
            vocab_word_id: newWord.id,
            test_number: a.test_number,
            student_answer: a.student_answer,
            is_correct: isCorrect,
            teacher_locked: a.teacher_locked,
            retake_answer: a.retake_answer,
            retake_is_correct: a.retake_is_correct,
          }
        })
        .filter((x): x is NonNullable<typeof x> => x !== null)

      if (toInsert.length > 0) {
        statements.push(...insertRows('student_vocab_answer', toInsert))
      }

      // week_score 재집계 (vocab_correct + vocab_retake_correct)
      const vocabCorrect = toInsert.filter((a) => a.is_correct).length
      const vocabRetakeCorrect = toInsert.filter((a) => !a.is_correct && a.retake_is_correct === true).length
      statements.push(updateRows('week_score', { vocab_correct: vocabCorrect, vocab_retake_correct: vocabRetakeCorrect }, sql`id=${weekScoreId}::uuid`, true))
    }
  }

  if (isSourceUpload) {
    statements.push(updateRows('week_score', { vocab_correct: null, vocab_retake_correct: null, vocab_photo_path: null }, sql`week_id=${weekId}::uuid`))
  }

  // ── 6. vocab_total 및 원본 메타데이터 업데이트 ───────────────────────
  const activeRestoredTest = ((oldTests ?? []) as OldTestRow[]).find((test) => test.is_active)
  const restoredActiveCount = activeRestoredTest
    ? testItemsToRestore.filter((item) => item.vocab_test_id === activeRestoredTest.id && newWordByStableKey.has(item.stableKey)).length
    : 0
  const weekUpdate: Record<string, unknown> = { vocab_total: sourceType ? 0 : restoredActiveCount > 0 ? restoredActiveCount : words.length }
  if (sourceType) {
    weekUpdate.vocab_source_type = sourceType
    weekUpdate.vocab_source_file_name = sourceFileName ?? null
    weekUpdate.vocab_source_uploaded_at = new Date().toISOString()
    weekUpdate.vocab_examples_generated_at = null
  }

  statements.push(updateRows('week', weekUpdate, sql`id=${weekId}::uuid`, true))
  await saveWeekPlan(authId, weekId, version, statements)

  return ok({ ok: true, saved: words.length, regraded: !isSourceUpload && backup.length > 0, words: newWords })
}
