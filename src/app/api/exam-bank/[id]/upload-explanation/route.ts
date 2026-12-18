import { getAuth, getTeacherId, err, ok } from '@/lib/api'
import { createServiceClient } from '@/lib/supabase/server'
import { parsePdfExplanationsHakpyungRanged, parsePdfExplanationsWithClaudeRanged } from '@/lib/anthropic'
import { createLlmExecution } from '@/lib/llm/client'
import { mergeExamVocabularyText, syncExamQuestionVocabulary } from '@/lib/exam-vocabulary'
import { enrichExamQuestionVocabulary } from '@/lib/vocab-enrichment'
import { workerEnabled } from '@/lib/pdf-import/types'
import { registerPdfImport } from '@/lib/pdf-import/server'
import { SaveError } from '@/lib/db/errors'
import { identifyFailureStage, monitorApi, reportOperationalFailure } from '@/lib/report-operational-failure'

export const maxDuration = 300

// 6, 9월 → 평가원 / 11월 → 수능 / 나머지 → 학평(교육청)
const HAKPYUNG_MONTHS = [3, 4, 5, 7, 10]

function isHakpyung(month: number): boolean {
  return HAKPYUNG_MONTHS.includes(month)
}

async function uploadExplanation(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { supabase, user } = await getAuth()
  if (!user) return err('인증 필요', 401)

  const teacherId = await getTeacherId(supabase, user.id)
  if (!teacherId) return err('선생님 정보 없음', 403)

  const { id } = await params
  const body = await request.json().catch(() => null)
  const storagePath: unknown = body?.storagePath
  if (typeof storagePath !== 'string' || !storagePath) return err('파일 경로 필요')

  // 소유권 + 시험 월 확인
  const { data: exam, error: examError } = await supabase
    .from('exam_bank')
    .select('id, exam_month, material_kind')
    .eq('id', id)
    .eq('teacher_id', teacherId)
    .maybeSingle()

  if (examError) reportOperationalFailure('bank-explanation-upload', 'exam-lookup')
  if (!exam) return err('시험을 찾을 수 없습니다', 404)
  if (exam.material_kind === 'textbook') return err('교재 해설은 교재 원문 검토에서 확인해주세요.')

  if (workerEnabled()) {
    try {
      return ok(await registerPdfImport({ kind: 'bank_explanation', teacherId, authId: user.id, targetId: id,
        onDispatchFailure: () => reportOperationalFailure('bank-explanation-upload', 'worker-dispatch'),
        storagePath, payload: { mimeType: 'application/pdf' } }), { status: 202 })
    } catch (error) {
      if (error instanceof SaveError) return err(error.message, error.status)
      return identifyFailureStage(err(error instanceof Error ? error.message : '작업 등록 실패', 503), 'upload-register')
    }
  }

  const hakpyung = isHakpyung(exam.exam_month)

  // Storage에서 PDF 다운로드
  const serviceClient = createServiceClient()
  const { data: fileBlob, error: downloadErr } = await serviceClient.storage
    .from('exam-pdf-temp')
    .download(storagePath)

  if (downloadErr || !fileBlob) {
    reportOperationalFailure('bank-explanation-upload', 'upload-download')
    return err(`파일 다운로드 실패: ${downloadErr?.message}`)
  }

  void serviceClient.storage.from('exam-pdf-temp').remove([storagePath])

  const buffer = await fileBlob.arrayBuffer()

  // 두 형식 모두 vision 출력 범위 분할(예열 + 범위 병렬)로 통일 — 추출과 AI 보완을 한 콜에:
  // 해석·출제의도는 원문 그대로 추출(창작 금지), 풀이·어휘는 원문 기반 작성 (학평은 원문에 없어 신규 작성).
  // 콘텐츠 필터에 걸린 범위는 문항 단위로 격리 재시도돼 진짜 걸린 문항만 결손된다 (skipped_questions).
  const { data: questionRows, error: questionsError } = await supabase
    .from('exam_bank_question')
    .select('id, question_number, question_type, passage, explanation_vocabulary')
    .eq('exam_bank_id', id)
  if (questionsError) { reportOperationalFailure('bank-explanation-upload', 'questions-lookup'); return err('기존 문항을 확인할 수 없습니다.', 500) }
  const questionMap = new Map((questionRows ?? []).map((q) => [q.question_number, q]))
  const expectedNumbers = [...questionMap.keys()].filter(n => n >= 18 && n <= 45).sort((a,b) => a - b)
  if (!expectedNumbers.length) return err('해설을 연결할 기존 문항이 없습니다.', 422)
  let explanations
  const execution = createLlmExecution()
  let skippedQuestions: number[] = []
  try {
    const parsed = hakpyung
      ? await parsePdfExplanationsHakpyungRanged(buffer, { execution, grouped: true, expectedNumbers })
      : await parsePdfExplanationsWithClaudeRanged(buffer, { execution, grouped: true, expectedNumbers })
    explanations = parsed.items
    skippedQuestions = parsed.skippedNumbers
  } catch (e) {
    reportOperationalFailure('bank-explanation-upload', 'inline-parsing')
    const msg = e instanceof Error ? e.message : String(e)
    return err(`해설 PDF 파싱 실패: ${msg}`, 422)
  }
  if (explanations.length === 0) {
    reportOperationalFailure('bank-explanation-upload', 'inline-parsing')
    return err('해설을 추출할 수 없습니다. PDF를 확인해주세요.', 422)
  }


  // 문항번호 매칭하여 UPDATE (빈 값은 skip하여 기존 데이터 보존)
  let updated = 0
  let updateFailed = false
  const normalizedWords = new Set<string>()
  for (const ex of explanations) {
    const question = questionMap.get(ex.question_number)
    // 기존 어휘와 병합 — 재업로드해도 이미 쌓인 단어를 잃지 않는다
    const vocabulary = ex.vocabulary?.trim()
      ? mergeExamVocabularyText(question?.explanation_vocabulary, ex.vocabulary, undefined, question?.passage ?? '') || ex.vocabulary
      : null

    const updateData: Record<string, unknown> = {}
    if (ex.intent?.trim()) updateData.explanation_intent = ex.intent
    if (ex.translation?.trim()) updateData.explanation_translation = ex.translation
    if (ex.solution?.trim()) updateData.explanation_solution = ex.solution
    if (vocabulary) updateData.explanation_vocabulary = vocabulary

    if (Object.keys(updateData).length === 0) {
      updated++
      continue
    }

    const { error } = await supabase
      .from('exam_bank_question')
      .update(updateData)
      .eq('exam_bank_id', id)
      .eq('question_number', ex.question_number)

    if (error) updateFailed = true
    else {
      if (question && vocabulary) {
        const synced = await syncExamQuestionVocabulary(supabase, question.id, vocabulary, question.question_type, question.passage)
        for (const word of synced.normalizedWords) normalizedWords.add(word)
      }
      updated++
    }
  }
  if (updateFailed) reportOperationalFailure('bank-explanation-upload', 'explanations-write')

  // 단어 DB 보강 (기존 generate-explanation 라우트에서 이식 — 뜻·예문 없는 신규 단어 채우기)
  let enriched = { candidates: 0, generated: 0, updated: 0 }
  if (normalizedWords.size > 0) {
    enriched = await enrichExamQuestionVocabulary(serviceClient, { normalizedWords: [...normalizedWords], limit: 300, batchSize: 40, execution })
  }

  return ok({
    updated,
    total: explanations.length,
    mode: hakpyung ? 'hakpyung' : 'standard',
    skipped_questions: skippedQuestions,
    enriched,
  })
}
export const POST = monitorApi('bank-explanation-upload', uploadExplanation)
