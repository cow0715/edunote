import { withTeacherTransaction } from '@/lib/db/transaction'
import { saveExampleBatch, type ExampleInput } from '@/lib/services/vocab-enrichment'
import { SaveError, saveErrorResponse, databaseErrorCode } from '@/lib/db/errors'
import { getAuth, getTeacherId, assertWeekOwner, err, ok } from '@/lib/api'
import { generateVocabExamples } from '@/lib/anthropic'
import { chunkVocabExampleBatches, needsExampleReview, VOCAB_EXAMPLE_BATCH_SIZE } from '@/lib/vocab-examples'
import { createLlmExecution } from '@/lib/llm/client'

// 배치 병렬 호출이라 보통 1분 안에 끝나지만, LLM 지연·재시도를 감안해 다른 LLM 라우트와 같은 상한을 둔다
export const maxDuration = 300

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { supabase, user } = await getAuth()
  const { id: weekId } = await params
  if (!user) return err('인증 필요', 401)
  const teacherId = await getTeacherId(supabase, user.id)
  if (!teacherId) return err('강사 정보 없음', 404)
  if (!await assertWeekOwner(supabase, weekId, teacherId)) return err('접근 권한 없음', 403)

  const { data: words, error } = await supabase
    .from('vocab_word')
    .select('id, english_word, part_of_speech, correct_answer, example_sentence, example_translation, example_distractor, example_source')
    .eq('week_id', weekId)
    .order('number')

  if (error) return err(error.message, 500)
  const missing = (words ?? []).filter(needsExampleReview)
  if (!missing.length) return ok({ generated: 0 })

  // 배치마다 생성 → 즉시 저장. 한 배치가 실패해도 나머지는 남고, 다시 누르면 빈 단어만 이어서 채운다.
  const bounded = new URL(request.url).searchParams.get('batch') === '1'
  const pending = bounded ? missing.slice(0, VOCAB_EXAMPLE_BATCH_SIZE) : missing
  const batches = chunkVocabExampleBatches(pending as ExampleInput[])
  const execution = createLlmExecution()
  const results = await Promise.allSettled(
    batches.map(async (batch) => {
      const examples = await generateVocabExamples(batch, { execution })
      const saved = await withTeacherTransaction(user.id, context => saveExampleBatch(context, weekId, batch as ExampleInput[], examples))
      return { generated: examples.filter(result => result.example).length, saved }
    })
  )

  let generated = 0
  let saved = 0
  let failedBatches = 0
  for (const result of results) {
    if (result.status === 'fulfilled') {
      generated += result.value.generated
      saved += result.value.saved
    } else {
      failedBatches += 1
      console.error('[regen-examples] batch failed', { code: databaseErrorCode(result.reason) ?? 'unknown' })
    }
  }

  if (saved === 0 && failedBatches > 0) {
    const failure = results.find(result => result.status === 'rejected')
    if (failure?.status === 'rejected' && (failure.reason instanceof SaveError || databaseErrorCode(failure.reason))) return saveErrorResponse(failure.reason)
    return err('예문 생성에 실패했습니다. 다시 시도해주세요.', 502)
  }
  return ok({ generated, saved, missing: missing.length, remaining: missing.length - saved, incomplete: saved < pending.length, failedBatches })
}
