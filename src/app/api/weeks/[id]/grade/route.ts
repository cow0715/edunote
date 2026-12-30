import { identifyFailureStage, monitorApi } from '@/lib/report-operational-failure'
import { warmDatabaseConnection } from '@/lib/db/pool'
import { rosterAtDate } from '@/lib/week-roster'
import type { GradeSaveResult, GradeVersion } from '@/lib/atomic-grade'
export async function GET(request: Request, args: { params: Promise<{ id: string }> }) {
  try { return await handleGET(request, args) } catch(error) { return saveErrorResponse(error) }
}
import { requireGradeToken, saveGradePlan, captureGradeVersions, applyGradePlan } from '@/lib/services/grade-save'
import { assertGradePhotosAvailable } from '@/lib/exam-photo'
import { randomUUID } from 'node:crypto'
import { createServiceClient } from '@/lib/supabase/service'
import { finalizeExamPhotoJob } from '@/lib/services/exam-photo-finalize'
import { sql } from 'drizzle-orm'
import { captureWeekVersion, saveImmediateWeekPlan, readingTotals } from '@/lib/services/week-save'
import { insertRows, updateRows, type Statement } from '@/lib/db/statements'
import { saveErrorResponse, SaveError } from '@/lib/db/errors'
import { getAuth, getTeacherId, assertWeekOwner, err, ok } from '@/lib/api'
import { gradeSubjectiveAnswers, SubjectiveStudentAnswer } from '@/lib/anthropic'
import { gradeMultiSelect } from '@/lib/grade-utils'
import { gradeOXAnswer, parseOXStudentInput } from '@/lib/ox-grading'
import { assignFindErrorAnswers, type FindErrorAssignment } from '@/lib/find-error-grading'
import { gradeObjective } from '@/lib/objective-grading'
import { extractBlankAnswer, extractChoiceAnswerIndex, parseChoiceOptions } from '@/lib/vocab-example-blank'

function one<T>(value: T | T[] | null | undefined): T | null {
  return Array.isArray(value) ? value[0] ?? null : value ?? null
}

// 과제/메모 단순 저장 (AI 채점 없음)
async function monitoredPATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { supabase, user } = await getAuth()
  const { id: weekId } = await params
  if (!user) return err('인증 필요', 401)
  const teacherId = await getTeacherId(supabase, user.id)
  if (!teacherId) return err('강사 정보 없음', 404)
  if (!await assertWeekOwner(supabase, weekId, teacherId)) return err('접근 권한 없음', 403)

  const { student_id, homework_done, memo, grade_version } = await request.json()
  if (!student_id) return err('student_id 필요')

  try {
    const version = requireGradeToken(grade_version)
    const result = await saveGradePlan(user.id, weekId, version, insertRows('week_score', [
      { week_id: weekId, student_id, ...(homework_done !== undefined ? { homework_done } : {}), ...(memo !== undefined ? { memo: memo || null } : {}) },
    ], ['week_id', 'student_id']), [student_id])
    return ok(result)
  } catch (error) { return saveErrorResponse(error) }

  return ok({ ok: true })
}

// 채점 현황 조회
async function handleGET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { supabase, user } = await getAuth()
  const { id: weekId } = await params
  if (!user) return err('인증 필요', 401)
  const teacherId = await getTeacherId(supabase, user.id)
  if (!teacherId) return err('강사 정보 없음', 404)
  if (!await assertWeekOwner(supabase, weekId, teacherId)) return err('접근 권한 없음', 403)

  // Local REST credentials allow RLS-scoped reads, but cannot issue edit tokens.
  // Never downgrade a configured connection failure or a version conflict.
  const readOnly = process.env.NODE_ENV === 'development' && !process.env.DATABASE_URL
  const initialVersion = readOnly ? null : await captureWeekVersion(user.id, weekId)
  const { data: week, error: weekError } = await supabase
    .from('week')
    .select('class_id, start_date')
    .eq('id', weekId)
    .single()

  if (weekError) throw new SaveError('주차 조회 실패', 503)
  if (!week) return err('주차 없음', 404)

  // 해당 주차 수업일 기준으로 재원 중이었던 학생만 조회
  const csQuery = supabase.from('class_student').select('*, student(*)').eq('class_id', week.class_id)
  if (!readOnly) void warmDatabaseConnection()

  const reads = await Promise.all([
    csQuery,
    supabase.from('week_score').select('*, student_answer(*), student_vocab_answer(*, vocab_word(*), vocab_word_variant(*))').eq('week_id', weekId),
    supabase.from('exam_question').select('*, exam_question_tag(concept_tag(*, concept_category(*)))').eq('week_id', weekId).eq('exam_type', 'reading').order('display_order', { nullsFirst: false }).order('question_number').order('sub_label', { nullsFirst: true }),
    supabase.from('vocab_word').select('id, number, english_word').eq('week_id', weekId).order('number'),
    supabase.from('vocab_test').select('id').eq('week_id', weekId).eq('is_active', true).order('created_at', { ascending: false }).limit(1).maybeSingle(),
  ])

  if (reads.some(result => result.error)) throw new SaveError('채점 자료 조회 실패', 503)
  const [{data: classStudents}, {data: weekScores}, {data: questions}, {data: vocabWords}, {data: activeVocabTest}] = reads

  let vocabTestItemByWordId = new Map<string, { test_number: number; prompt_text: string | null; prompt_source: string | null; vocab_word_variant?: { word: string; meaning: string | null; relation_type: string } | null }>()
  if (activeVocabTest?.id) {
    const { data: testItems, error: testItemsError } = await supabase
      .from('vocab_test_item')
      .select('vocab_word_id, test_number, prompt_text, prompt_source, vocab_word_variant(word, meaning, relation_type)')
      .eq('vocab_test_id', activeVocabTest.id)
    if (testItemsError) throw new SaveError('시험 문항 조회 실패',503)
    vocabTestItemByWordId = new Map((testItems ?? []).map((item) => [
      item.vocab_word_id,
      { ...item, vocab_word_variant: one(item.vocab_word_variant) },
    ]))
  }

  const displayWeekScores = (weekScores ?? []).map((score) => ({
    ...score,
    student_vocab_answer: (score.student_vocab_answer ?? []).map((answer: { vocab_word_id: string; test_number: number | null; test_word: string | null; test_source: string | null; vocab_word?: { english_word: string; correct_answer?: string | null; example_sentence?: string | null } | null; vocab_word_variant?: { word: string; meaning: string | null; relation_type: string } | null }) => {
      const testItem = vocabTestItemByWordId.get(answer.vocab_word_id)
      const variant = answer.vocab_word_variant ?? testItem?.vocab_word_variant ?? null
      const testSource = variant?.relation_type ?? answer.test_source ?? testItem?.prompt_source ?? null
      const isExample = testSource === 'example' || testSource === 'example_meaning' || testSource === 'example_choice'
      // 예문 유형 정답: 뜻쓰기는 한글 뜻, 빈칸/선택은 원문·시험지 문장으로 역산한 영어
      let testAnswer: string | null = null
      if (testSource === 'example_meaning') {
        testAnswer = answer.vocab_word?.correct_answer ?? null
      } else if (testSource === 'example') {
        testAnswer = extractBlankAnswer(answer.vocab_word?.example_sentence, testItem?.prompt_text) ?? answer.vocab_word?.english_word ?? null
      } else if (testSource === 'example_choice') {
        const index = extractChoiceAnswerIndex(answer.vocab_word?.example_sentence, testItem?.prompt_text)
        const options = parseChoiceOptions(testItem?.prompt_text)
        testAnswer = (index !== null && options ? options[index] : null) ?? answer.vocab_word?.english_word ?? null
      }
      return {
        ...answer,
        test_number: answer.test_number ?? testItem?.test_number ?? null,
        // 예문 유형은 test_word 에 원본 단어, test_prompt 에 인쇄된 문장을 따로 내린다
        test_word: isExample
          ? (answer.test_word ?? answer.vocab_word?.english_word ?? null)
          : (variant?.word ?? answer.test_word ?? testItem?.prompt_text ?? null),
        test_source: testSource,
        test_prompt: isExample ? (testItem?.prompt_text ?? null) : null,
        test_answer: testAnswer,
      }
    }),
  }))

  let attendance: { student_id: string; status: string }[] = []
  if (week.start_date) {
    const { data: att, error: attendanceError } = await supabase
      .from('attendance')
      .select('student_id, status')
      .eq('class_id', week.class_id)
      .eq('date', week.start_date)
    if (attendanceError) throw new SaveError('출결 조회 실패',503)
    attendance = att ?? []
  }

  const sortedClassStudents = rosterAtDate(classStudents ?? [], week.start_date, [...(weekScores ?? []).map(score => score.student_id), ...attendance.map(record => record.student_id)]).sort((a, b) =>
    ((a.student as { name?: string } | null)?.name ?? '').localeCompare(
      (b.student as { name?: string } | null)?.name ?? '', 'ko'
    )
  )

  const result = { classStudents: sortedClassStudents, weekScores: displayWeekScores, questions, attendance, vocabWords }
  if (initialVersion === null) return ok({ ...result, readOnly: true, grade_versions: [] })
  const grade_versions = await captureGradeVersions(user.id,weekId,sortedClassStudents.map(cs=>cs.student_id),initialVersion)
  return ok({ grade_versions, ...result })
}

// 일괄 저장 + 서술형 AI 배치 채점
async function monitoredPOST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    return await handlePost(request, params)
  } catch (e) {
    return saveErrorResponse(e)
  }
}

async function handlePost(request: Request, params: Promise<{ id: string }>) {
  const startedAt = performance.now()
  let stageAt = startedAt
  const timings: string[] = []
  const dbTimings: string[] = []
  function mark(stage: string) { const now = performance.now(); timings.push(`${stage};dur=${(now - stageAt).toFixed(1)}`); stageAt = now }
  const { supabase, user } = await getAuth()
  const { id: weekId } = await params
  if (!user) return err('인증 필요', 401)

  type GradeRow = {
    grade_version: GradeVersion
    exam_photo_path?: string | null
    student_id: string
    student_name: string
    present: boolean
    vocab_correct: number | null
    reading_present: boolean
    reading_correct: number | null
    homework_done: number | null
    memo: string
    answers: {
      exam_question_id: string
      student_answer: number | null
      student_answer_text?: string
      ox_selection?: string | null
      is_correct?: boolean
      needs_review?: boolean
      ai_feedback?: string
      teacher_confirmed?: boolean
    }[]
  }

  let rows: GradeRow[]
  let skipAI = false
  let answersOnlyDraft = false
  let preview = false
  let photoJobId: string | undefined
  let finalizePhotoJobId: string | undefined
  try {
    const body = await request.json()
    if (Array.isArray(body)) {
      rows = body
    } else {
      rows = body.rows
      skipAI = body.skip_ai ?? false
      preview = body.preview === true
      photoJobId = preview && typeof body.photoJobId === 'string' ? body.photoJobId : undefined
      finalizePhotoJobId = !preview && typeof body.finalizePhotoJobId === 'string' ? body.finalizePhotoJobId : undefined
      skipAI = preview ? false : !!finalizePhotoJobId || skipAI
      answersOnlyDraft = skipAI && body.draft_only === true && !finalizePhotoJobId
    }
  } catch {
    return err('요청 데이터 파싱 실패')
  }

  let teacherId: string | null = null
  if (!answersOnlyDraft) {
    teacherId = await getTeacherId(supabase, user.id)
    if (!teacherId) return err('강사 정보 없음', 404)
    if (!await assertWeekOwner(supabase, weekId, teacherId)) return err('접근 권한 없음', 403)
  }
  // Draft authorization is checked once inside withTeacherTransaction + lockWeek,
  // using the same verified user, approved teacher and class/week ownership.
  mark('auth')

  if (!Array.isArray(rows) || rows.some(row => !row.student_id || !Array.isArray(row.answers))) throw new SaveError('채점 데이터가 올바르지 않습니다.')
  if (new Set(rows.map(row => row.student_id)).size !== rows.length) throw new SaveError('학생이 중복되었습니다.')
  if (!Array.isArray(rows) || !rows.length) throw new SaveError('학생 목록이 비어 있습니다.',422)
  const studentIds = rows.map(row => row.student_id)
  const version = Object.fromEntries(rows.map(row => [row.student_id, requireGradeToken(row.grade_version)]))
  await assertGradePhotosAvailable(supabase, weekId, rows)
  let savedResult: GradeSaveResult | undefined
  async function readInputs() {
    return Promise.all([
      supabase.from('week_score').select('id,student_id').eq('week_id', weekId),
      supabase.from('exam_question').select('id, question_number, sub_label, correct_answer, extra_correct_answers, all_correct, correct_answer_text, grading_criteria, question_style, question_text, question_stem, passage').eq('week_id', weekId).eq('exam_type', 'reading'),
    ])
  }
  type Inputs = Awaited<ReturnType<typeof readInputs>>
  async function buildPlan([{ data: existingScores, error: existingError }, { data: allQuestions, error: questionsError }]: Inputs, currentReadingTotal?: number) {
    const statements: Statement[] = []
    mark('read')
    if (existingError) throw new SaveError('채점 자료 조회 실패', 503)
    const scoreMap = new Map((existingScores ?? []).map(score => [score.student_id, score.id]))
    if (questionsError) throw new SaveError('문항 조회 실패', 503)
    const questionMap = new Map(allQuestions?.map((q) => [q.id, q]) ?? [])

    // 서술형/오류교정 배치 채점용 수집 (모두 AI 경로)
    const subjectiveForGrading: SubjectiveStudentAnswer[] = []
    const processedScoreIds: string[] = []
    const previewRows = new Map<string, GradeRow>()
    const previewAnswers = new Map<string, GradeRow['answers'][number]>()

    for (const row of rows) {
      // Compatibility with old clients/cache: an excluded row is never a deletion command.
      // Current backoffice includes all roster students independently of attendance.
      if (row.present === false) continue
      if (row.answers.some(answer => !questionMap.has(answer.exam_question_id))) throw new SaveError('다른 주차의 문항을 저장할 수 없습니다.', 403)
      const score = { id: scoreMap.get(row.student_id) ?? randomUUID() }
      statements.push(...insertRows('week_score', [{ id: score.id, week_id: weekId, student_id: row.student_id,
        reading_correct: row.reading_present === false ? null : row.reading_correct,
        ...(row.reading_present !== false && row.exam_photo_path ? { exam_photo_path: row.exam_photo_path } : {}),
        // Background exam drafts must not overwrite a newer vocabulary/memo/homework save.
        ...(!answersOnlyDraft && !finalizePhotoJobId ? { vocab_correct: row.vocab_correct, homework_done: row.homework_done, memo: row.memo || null } : !scoreMap.has(row.student_id) ? { vocab_correct: null, homework_done: null, memo: null } : {}) }], ['week_id','student_id'], answersOnlyDraft))

      // reading_present=false이면 answers 처리 스킵 + reading_correct=null 이미 upsert됨
      if (row.reading_present === false) continue

      if (row.answers.length > 0) {
        // Directly entered scores (including 0) have no answer rows to aggregate.
        processedScoreIds.push(score.id)
        // find_error: 같은 문항의 소문항들을 모아 순서 무관 집합 매칭으로 코드 선채점.
        // 확정 정오는 여기서 끝나고, 의미 비교가 필요한 답('ai')만 AI 배치로 넘어간다.
        const findErrorVerdicts = new Map<string, FindErrorAssignment>()
        {
          const byQuestion = new Map<number, { id: string; text: string }[]>()
          for (const a of row.answers) {
            const q = questionMap.get(a.exam_question_id)
            if (q?.question_style !== 'find_error' || a.teacher_confirmed) continue
            const arr = byQuestion.get(q.question_number) ?? []
            arr.push({ id: a.exam_question_id, text: a.student_answer_text ?? '' })
            byQuestion.set(q.question_number, arr)
          }
          for (const items of byQuestion.values()) {
            const keyRows = items.map(({ id }) => ({ id, correctAnswerText: questionMap.get(id)?.correct_answer_text ?? null }))
            for (const assignment of assignFindErrorAnswers(keyRows, items.map((i) => i.text))) {
              findErrorVerdicts.set(assignment.id, assignment)
            }
          }
        }

        const answersToUpsert = row.answers.map((a) => {
          const q = questionMap.get(a.exam_question_id)
          const style = q?.question_style ?? 'objective'

          // 선생님이 확정한 답안 → AI 재채점 없이 그대로 보존
          if (a.teacher_confirmed) {
            const isTextAnswer = style === 'subjective' || style === 'multi_select' || style === 'find_error'
            return {
              week_score_id: score.id,
              exam_question_id: a.exam_question_id,
              student_answer: isTextAnswer ? null : a.student_answer,
              student_answer_text: finalizePhotoJobId && style === 'ox' ? parseOXStudentInput(a.student_answer_text).correction : isTextAnswer ? (a.student_answer_text ?? null) : null,
              ox_selection: style === 'ox' ? (a.ox_selection ?? (finalizePhotoJobId ? parseOXStudentInput(a.student_answer_text).oxSelection : null)) : null,
              is_correct: a.is_correct ?? false,
              needs_review: false,
              teacher_confirmed: true,
            }
          }

          if (style === 'ox') {
            // UI 포맷("O"/"X 수정어"/"T"/"F") → ox_selection + student_answer_text(수정어만) 분리
            const { oxSelection, correction } = parseOXStudentInput(a.student_answer_text)
            // 판정은 채점지 UI 와 같은 함수로 — 규칙이 두 군데로 갈라지지 않게 한다.
            // 미체크(빈칸)도 오답이다.
            const is_correct = gradeOXAnswer(q ?? {}, a.student_answer_text)
            return {
              week_score_id: score.id,
              exam_question_id: a.exam_question_id,
              student_answer: null,
              student_answer_text: correction,
              ox_selection: oxSelection,
              is_correct,
              needs_review: false,
              teacher_confirmed: false,
            }
          }

          const isTextAnswer = style === 'subjective' || style === 'multi_select' || style === 'find_error'
          const isSubjective = style === 'subjective'

          let is_correct: boolean
          let needs_review = false
          let ai_feedback: string | null = null

          if (style === 'objective') {
            // 복수정답(extra_correct_answers)·전원정답(all_correct)은 문항 편집 API 의 재채점과 같은 규칙
            is_correct = q ? (gradeObjective(q, a.student_answer) ?? false) : false
          } else if (style === 'find_error') {
            const assignment = findErrorVerdicts.get(a.exam_question_id)
            if (finalizePhotoJobId || (assignment?.verdict === 'ai' && skipAI)) {
              // draft 저장: AI 미확정 답은 기존 채점 결과 보존
              is_correct = a.is_correct ?? false
              needs_review = a.needs_review ?? false
              ai_feedback = a.ai_feedback ?? null
            } else {
              is_correct = assignment?.verdict === 'correct'
            }
            // 집합 매칭이 답을 제 정답 행으로 재배열했을 수 있다 → 배정된 텍스트로 저장
            return {
              week_score_id: score.id,
              exam_question_id: a.exam_question_id,
              student_answer: null,
              student_answer_text: finalizePhotoJobId ? (a.student_answer_text ?? null) : assignment?.text || null,
              ox_selection: null,
              is_correct,
              needs_review,
              teacher_confirmed: false,
              ai_feedback,
            }
          } else if (style === 'multi_select') {
            is_correct = q?.correct_answer_text ? gradeMultiSelect(q.correct_answer_text, a.student_answer_text ?? '') : false
          } else if (isSubjective && skipAI) {
            // draft 저장 시: 기존 AI 채점 결과 보존 (덮어쓰지 않음)
            is_correct = a.is_correct ?? false
            needs_review = a.needs_review ?? false
            ai_feedback = a.ai_feedback ?? null
          } else {
            is_correct = false // subjective: AI 채점 후 업데이트
          }

          return {
            week_score_id: score.id,
            exam_question_id: a.exam_question_id,
            student_answer: isTextAnswer ? null : a.student_answer,
            student_answer_text: isTextAnswer ? (a.student_answer_text ?? null) : null,
            ox_selection: null,
            is_correct,
            needs_review,
            teacher_confirmed: false,
            ...(isSubjective && { ai_feedback }),
          }
        })

        if (preview) {
          const graded = row.answers.map((answer, index) => {
            const saved = answersToUpsert[index]
            const output = { ...answer, is_correct: saved.is_correct, needs_review: saved.needs_review,
              teacher_confirmed: saved.teacher_confirmed, ai_feedback: ('ai_feedback' in saved ? saved.ai_feedback : answer.ai_feedback) ?? '',
              ...(questionMap.get(answer.exam_question_id)?.question_style === 'find_error'
                ? { student_answer_text: saved.student_answer_text ?? '' } : {}) }
            previewAnswers.set(`${score.id}:${answer.exam_question_id}`, output)
            return output
          })
          previewRows.set(row.student_id, { ...row, answers: graded })
        }
        statements.push(...insertRows('student_answer', answersToUpsert, ['week_score_id','exam_question_id'], answersOnlyDraft))

        if (skipAI) continue

      // AI 배치 채점 수집 — subjective 전부 + find_error 중 코드가 확정 못한 것('ai')만
        for (const a of row.answers) {
          if (a.teacher_confirmed) continue  // 선생님 확정 답안은 재채점 스킵
          const q = questionMap.get(a.exam_question_id)
          if (q?.question_style !== 'subjective' && q?.question_style !== 'find_error') continue
          // find_error: 코드가 정오를 확정한 답은 AI 로 보내지 않는다. 텍스트도 배정된 것 사용.
          const assignment = q.question_style === 'find_error' ? findErrorVerdicts.get(a.exam_question_id) : undefined
          if (q.question_style === 'find_error' && assignment?.verdict !== 'ai') continue
          const textForGrading = (assignment?.text ?? a.student_answer_text ?? '').trim()
          if (!textForGrading) continue
          subjectiveForGrading.push({
            week_score_id: score.id,
            exam_question_id: a.exam_question_id,
            question_number: q.question_number,
            sub_label: q.sub_label ?? null,
            student_name: row.student_name,
            student_answer_text: textForGrading,
          })
        }
      }
    }

    mark('prepare')
    const aiStatements: Statement[] = []
    // 서술형/오류교정 AI 배치 채점 (skip_ai=true이면 건너뜀)
    if (!skipAI && subjectiveForGrading.length > 0) {
      const uniqueKeys = [...new Set(subjectiveForGrading.map((a) => `${a.question_number}__${a.sub_label ?? ''}`))]
      const subjectiveQuestions = uniqueKeys
        .map((key) => {
          const [qNumStr, subLabel] = key.split('__')
          const qNum = Number(qNumStr)
          const sub = subLabel || null
          const q = allQuestions?.find((q) => q.question_number === qNum && q.sub_label === sub && (q.question_style === 'subjective' || q.question_style === 'find_error'))
          return q ? {
            question_number: q.question_number,
            sub_label: q.sub_label ?? null,
            correct_answer_text: q.correct_answer_text ?? '',
            question_text: q.question_text,
            question_stem: q.question_stem,
            passage: q.passage,
            grading_criteria: q.grading_criteria,
            question_style: q.question_style as 'subjective' | 'find_error',
          } : null
        })
        .filter((q): q is NonNullable<typeof q> => q !== null && q.correct_answer_text !== '')

      if (subjectiveQuestions.length > 0) {
        try {
          const gradingResults = await gradeSubjectiveAnswers(subjectiveQuestions, subjectiveForGrading)
          if (gradingResults.some(result => result.grading_failure) || gradingResults.length !== subjectiveForGrading.length || new Set(gradingResults.map(result => `${result.week_score_id}:${result.exam_question_id}`)).size !== subjectiveForGrading.length) throw new SaveError('일부 답안의 채점 결과가 누락되거나 실패했습니다.',503)
          const expectedPairs = new Set(subjectiveForGrading.map(answer => `${answer.week_score_id}:${answer.exam_question_id}`))
          for (const result of gradingResults) {
            if (!expectedPairs.has(`${result.week_score_id}:${result.exam_question_id}`)) throw new SaveError('AI 채점 응답이 올바르지 않습니다.', 422)
            const answer = previewAnswers.get(`${result.week_score_id}:${result.exam_question_id}`)
            if (answer) Object.assign(answer, { is_correct: result.is_correct, needs_review: result.needs_review, ai_feedback: result.ai_feedback })
            aiStatements.push(updateRows('student_answer', { is_correct: result.is_correct, needs_review: result.needs_review, ai_feedback: result.ai_feedback },
              sql`week_score_id=${result.week_score_id}::uuid and exam_question_id=${result.exam_question_id}::uuid`, true))
          }
        } catch (e) {
          throw new SaveError(e instanceof Error ? e.message : 'AI 채점 실패. 기존 답안은 유지됩니다.',503)

        }
      }
    }

    mark('ai')
    statements.push(...aiStatements, ...readingTotals(processedScoreIds))
    if (allQuestions?.length && (!answersOnlyDraft || currentReadingTotal === 0)) statements.push(updateRows('week', { reading_total: allQuestions.length }, sql`id=${weekId}::uuid and reading_total=0`))
    return { statements, gradedRows: rows.map(row => previewRows.get(row.student_id) ?? row) }
  }

  if (preview) {
    const { gradedRows } = await buildPlan(await readInputs())
    if (photoJobId) {
      const { error, status } = await createServiceClient().rpc('save_initial_exam_photo_grades', {
        p_job_id: photoJobId, p_week_id: weekId, p_teacher_id: teacherId, p_rows: gradedRows,
      })
      if (error) {
        const message = '1차 채점 결과를 작업에 저장하지 못했습니다. 작업을 다시 열어 주세요.'
        if (error.code === '40001') return err(message, 409)
        const timedOut = status === 504 || ['57014', 'PGRST003'].includes(error.code)
        return identifyFailureStage(err(message, 503), timedOut ? 'initial-grade-timeout' : 'initial-grade-write')
      }
    }
    return ok({ rows: gradedRows })
  }
  if (finalizePhotoJobId) {
    const { statements } = await buildPlan(await readInputs())
    const saved = await finalizeExamPhotoJob(user.id, weekId, finalizePhotoJobId, rows, version, statements)
    console.info('[reading-photo-finalize]', JSON.stringify({ jobId: finalizePhotoJobId, replayed: saved.replayed, count: saved.versions.length }))
    return ok({ ok: saved.ok, versions: saved.versions })
  }

  if (answersOnlyDraft) {
    // No network/AI work while locked: read, code-grade and write in the same transaction.
    // Final grading keeps its optimistic snapshot/compare around the external AI call.
    await saveImmediateWeekPlan(user.id, weekId, studentIds, async context => {
      mark('snapshot')
      const result = await context.tx.execute(sql`select
        (select reading_total from public.week where id=${weekId}::uuid) as reading_total,
        (select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'student_id', s.student_id)), '[]'::jsonb)
          from public.week_score s where s.week_id=${weekId}::uuid
            and ${studentIds.length ? sql`s.student_id in (${sql.join(studentIds.map(id => sql`${id}::uuid`), sql`, `)})` : sql`false`}) as scores,
        (select coalesce(jsonb_agg(to_jsonb(q)), '[]'::jsonb)
          from (select id, question_number, sub_label, correct_answer, extra_correct_answers, all_correct,
            correct_answer_text, question_style, null::text as grading_criteria, null::text as question_text,
            null::text as question_stem, null::text as passage
            from public.exam_question where week_id=${weekId}::uuid) q) as questions`)
      const data = result.rows[0]
      const plan = await buildPlan([
        { data: data.scores as Inputs[0]['data'], error: null },
        { data: data.questions as Inputs[1]['data'], error: null },
      ] as Inputs, Number(data.reading_total))
      savedResult = await applyGradePlan(context, weekId, version, plan.statements, studentIds)
      return []
    }, (stage, duration) => dbTimings.push(`${stage};dur=${duration.toFixed(1)}`))
  } else {
    const current = await captureGradeVersions(user.id, weekId, studentIds)
    if (current.some(value => value.revision !== version[value.student_id])) throw new SaveError('답안이 변경됐습니다. 입력은 유지됩니다. 새로고침 후 다시 시도해주세요.',409)
    mark('snapshot')
    const plan = await buildPlan(await readInputs())
    savedResult = await saveGradePlan(user.id, weekId, version, plan.statements, studentIds)
  }
  mark('commit')
  timings.push(...dbTimings)
  timings.push(`total;dur=${(performance.now() - startedAt).toFixed(1)}`)
  if (process.env.NODE_ENV === 'development' && answersOnlyDraft) console.info('[grade-draft-timing]', timings.join(', '))
  return ok({ ...savedResult }, { headers: { 'Server-Timing': timings.join(', ') } })
}

export const POST = monitorApi('grade-save', monitoredPOST, 'post')
export const PATCH = monitorApi('grade-save', monitoredPATCH, 'patch')
