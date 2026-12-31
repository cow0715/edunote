import { allowed, type WeekPolicy } from '@/lib/week-policy'
import { enrollmentDay } from '@/lib/week-roster'
import { enrolledForLesson } from '@/lib/course-week-access'
import { cache } from 'react'
import type { QuestionPresentation } from '@/lib/question-presentation'
import { createServiceClient } from '@/lib/supabase/server'
import { buildWeekDisplayMap, getPeriodForWeek, isWeekInPeriod, type ClassPeriod, type WeekForPeriod } from '@/lib/class-periods'
import { extractBlankAnswer, extractChoiceAnswerIndex, parseChoiceOptions } from '@/lib/vocab-example-blank'
import { SHARE_CLOSED_ERROR, SHARE_EXPIRED_ERROR, SHARE_NOT_FOUND_ERROR, loadShareAccess, resolveShareToken } from '@/lib/share-access'
import { NextResponse } from 'next/server'
import { loadConceptReviews } from '@/lib/question-concept-service'

type ClassRow = {
  id: string
  name: string
  start_date: string
  end_date: string
  academic_year: number | null
  school_name: string | null
  grade_level: number | null
  class_type: 'regular' | 'special' | null
  learning_mode: string
  archived_at: string | null
}

type EnrollmentRow = {
  class_id: string
  joined_at: string | null
  left_at: string | null
}

type StudentRow = {
  id: string
  teacher_id: string
  name: string
  school: string | null
  grade: string | null
}

type ExamQuestionRow = QuestionPresentation & {
  id: string
  week_id: string
  question_number: number
  sub_label: string | null
  exam_type: string | null
  question_style: string | null
  correct_answer: number | null
  correct_answer_text: string | null
  explanation: string | null
  question_text: string | null
  question_stem: string | null
  passage: string | null
  choices: string[] | null
  needs_source_image: boolean | null
  source_image_reason: string | null
  source_page: number | null
  source_image_path: string | null
}

type RawStudentAnswerRow = {
  exam_question: ExamQuestionRow | ExamQuestionRow[] | null
  [key: string]: unknown
}

type ConceptCategoryRow = { id: string; name: string }

type ConceptTagRow = {
  id: string
  name: string
  concept_category_id: string | null
  concept_category: ConceptCategoryRow | ConceptCategoryRow[] | null
}

type QuestionTagRow = {
  exam_question_id: string
  concept_tag: ConceptTagRow | ConceptTagRow[] | null
}

type WeekScoreAverageRow = {
  week_id: string
  reading_correct: number | null
  vocab_correct: number | null
}

type ShareWeekRow = WeekForPeriod & {
  course_policy?: WeekPolicy | null
  vocab_list_public?: boolean
  vocab_total: number
  reading_total: number
  homework_total: number
  answer_sheet_path: string | null
  created_at: string
}

function one<T>(value: T | T[] | null | undefined): T | null {
  return Array.isArray(value) ? value[0] ?? null : value ?? null
}

function emptyShare(student: unknown, periodOptions: unknown[] = []) {
  return NextResponse.json({
    student,
    classes: [],
    currentPeriod: null,
    periodOptions,
    weeks: [],
    weekScores: [],
    studentAnswers: [],
    vocabAnswers: [],
    vocabWords: [],
    attendance: [],
    clinicAttendance: [],
    classAverages: {},
  })
}

// Request-scoped only. Metadata, the portal and the report share one access check.
export const reportAccess = cache(async (token:string,parentOnly=false) => {
  const supabase = createServiceClient()
  const found = await resolveShareToken<StudentRow & {father_phone:string|null;mother_phone:string|null}>(supabase,token,'id,teacher_id,name,school,grade,father_phone,mother_phone')
  if (found.status!=='ok') return {status:found.status} as const
  const access = await loadShareAccess(supabase, found.student.id)
  if (!access.canView) return {status:'closed'} as const
  const {canReadReport}=await import('@/lib/parent-access')
  if(!await canReadReport(found.student,parentOnly))return {status:'auth'} as const
  const {id,teacher_id,name,school,grade}=found.student
  return {status:'ok',student:{id,teacher_id,name,school,grade},access} as const
})

export async function loadReport(token:string,periodId:string|null,allScope=false,studentView=false) {
  const found=await reportAccess(token)
  if(found.status==='auth')return NextResponse.json({error:'인증이 필요합니다.'},{status:401})
  if (found.status==='expired') return NextResponse.json({error:SHARE_EXPIRED_ERROR},{status:410})
  if (found.status==='closed') return NextResponse.json({error:SHARE_CLOSED_ERROR},{status:403})
  if (found.status!=='ok') return NextResponse.json({error:SHARE_NOT_FOUND_ERROR},{status:404})
  const own=studentView&&(await (await import('@/lib/course-access')).studentAccount())===found.student.id
  return buildReport(found.student,found.access,periodId,allScope,own)
}

// Server-only. The caller must authorize the student before building the report.
export async function buildReport(student:StudentRow,access:Awaited<ReturnType<typeof loadShareAccess>>,periodId:string|null,allScope=false,studentView=false) {
  const supabase=createServiceClient()
  const enrollments = access.enrollments as EnrollmentRow[]
  const allClassIds = [...new Set(enrollments.map((cs) => cs.class_id).filter(Boolean))]

  // 반 정보와 기간은 서로 무관 — 같이 던진다
  const [{ data: allClassRows }, { data: allPeriodsData }, {data:periodWeekRows}] = await Promise.all([
    supabase
      .from('class')
      .select('id, name, start_date, end_date, academic_year, school_name, grade_level, class_type, learning_mode, archived_at')
      .in('id', allClassIds),
    supabase
      .from('class_period')
      .select('*')
      .in('class_id', allClassIds)
      .order('sort_order')
      .order('start_date'),
    supabase.from('week').select('id,class_id,week_number,start_date').in('class_id',allClassIds),
  ])

  const allClasses = (allClassRows ?? []) as ClassRow[]
  const classById = new Map(allClasses.map((c) => [c.id, c]))
  const activeClassIds = enrollments
    .filter((cs) => !cs.left_at && !classById.get(cs.class_id)?.archived_at)
    .map((cs) => cs.class_id)

  if (activeClassIds.length === 0) {
    return NextResponse.json({ error: '공유가 종료되었습니다' }, { status: 403 })
  }

  const allPeriods = (allPeriodsData ?? []) as ClassPeriod[]

  // 기간 선택 시트가 "N회차" 를 보여주고 0회차 기간을 못 고르게 막으려면 회차 수가 필요하다.
  // week 에는 기간 컬럼이 없다 — 기간 소속은 아래 응답 조립과 같은 날짜 매핑(getPeriodForWeek)으로 정한다.
  // (예전엔 존재하지 않는 week.class_period_id 를 조회해 항상 0회차가 됐고, 시트의 다른 기간이 전부 비활성화됐다.)
  // Preserve legacy reports. In active course classes only enrollment dates count toward the report.
  const starts=new Map(enrollments.map(e=>[e.class_id,enrollmentDay(e.joined_at)??'']))
  const inEnrollment=(w:Pick<WeekForPeriod,'class_id'|'start_date'>)=>classById.has(w.class_id) &&
    (classById.get(w.class_id)?.learning_mode!=='csat'||enrolledForLesson(w,starts))
  const periodWeeks=(periodWeekRows??[]) as WeekForPeriod[]
  const weekCountByPeriod = new Map<string, number>()
  for (const row of periodWeeks) {
    if(!inEnrollment(row))continue
    const period = getPeriodForWeek(row, allPeriods)
    if (!period) continue
    weekCountByPeriod.set(period.id, (weekCountByPeriod.get(period.id) ?? 0) + 1)
  }

  const periodOptions = allPeriods.map((period) => ({
    id: period.id,
    class_id: period.class_id,
    class_name: classById.get(period.class_id)?.name ?? '',
    class_type: classById.get(period.class_id)?.class_type ?? 'regular',
    label: period.label,
    start_date: period.start_date,
    end_date: period.end_date,
    is_current: period.is_current,
    is_active_class: activeClassIds.includes(period.class_id),
    week_count: weekCountByPeriod.get(period.id) ?? 0,
  }))

  // 기본 화면은 정규반만 — 특강반은 기간 선택으로 전환 (정규반이 없으면 전체)
  const regularActiveClassIds = activeClassIds.filter(
    (id) => (classById.get(id)?.class_type ?? 'regular') === 'regular',
  )
  let selectedClassIds = regularActiveClassIds.length > 0 ? regularActiveClassIds : activeClassIds
  let selectedPeriods = allPeriods.filter((period) =>
    selectedClassIds.includes(period.class_id) && period.is_current
  )

  if (periodId) {
    const selectedPeriod = allPeriods.find((period) => period.id === periodId)
    if (!selectedPeriod) return NextResponse.json({ error: '기간을 찾을 수 없습니다' }, { status: 404 })
    if (!activeClassIds.includes(selectedPeriod.class_id)) {
      return NextResponse.json({ error: '공유가 종료되었습니다' }, { status: 403 })
    }
    selectedClassIds = [selectedPeriod.class_id]
    selectedPeriods = [selectedPeriod]
  }

  if (selectedClassIds.length === 0) return emptyShare(student, periodOptions)

  const classes = allClasses.filter((c) => selectedClassIds.includes(c.id))

  // 주차 목록과 출결 두 종류는 서로 무관 — 같이 던진다 (출결은 뒤쪽 응답 조립에서만 쓴다)
  const [{ data: rawWeeks }, { data: attendanceRecords }, { data: clinicAttendanceRecords }] = await Promise.all([
    supabase
      .from('week')
      .select('*')
      .in('class_id', selectedClassIds)
      .order('week_number'),
    supabase
      .from('attendance')
      .select('id, class_id, date, status, scanned_at')
      .in('class_id', selectedClassIds)
      .eq('student_id', student.id)
      .order('date', { ascending: false }),
    supabase
      .from('clinic_attendance')
      .select('id, clinic_slot_id, date, status, clinic_slot(class_id, weekday, starts_at, ends_at)')
      .eq('student_id', student.id)
      .eq('teacher_id', student.teacher_id)
      .order('date', { ascending: false }),
  ])

  const allSelectedWeeks = (rawWeeks ?? []) as ShareWeekRow[]

  const selectedPeriodByClassId = new Map(selectedPeriods.map((period) => [period.class_id, period]))
  // 출결은 주차 점수가 없어도 유효하다. 정규 수업은 반별 기간, 반 구분이 없는 클리닉은 선택한 기간들의 합집합을 쓴다.
  const includesDate = (period: ClassPeriod, date: string) =>
    period.start_date <= date && (!period.end_date || date <= period.end_date)
  const attendance = (attendanceRecords ?? []).map(row=>row.status==='absent'?{...row,scanned_at:null}:row).filter(row => {
    if (!inEnrollment({class_id: row.class_id, start_date: row.date})) return false
    const period = selectedPeriodByClassId.get(row.class_id)
    return allScope || !period || includesDate(period, row.date)
  })
  const clinicAttendance = (clinicAttendanceRecords ?? []).filter(row => {
    const slot = Array.isArray(row.clinic_slot) ? row.clinic_slot[0] : row.clinic_slot
    if (!slot?.class_id) return allScope || !selectedPeriods.length || selectedPeriods.some(period => includesDate(period, row.date))
    if (!selectedClassIds.includes(slot.class_id)) return false
    if (!inEnrollment({class_id: slot.class_id, start_date: row.date})) return false
    const period = selectedPeriodByClassId.get(slot.class_id)
    return allScope || !period || includesDate(period, row.date)
  })
  // scope=all 이면 기간 경계를 무시하고 그 반의 회차를 전부 준다.
  // 기간별 그룹 헤더는 week.class_period_id 로 클라이언트가 나눈다.
  // Match loadCourse for enrolled classes that have not set up a period yet.
  // A failed period lookup must never broaden the report.
  const classesWithPeriods = new Set(allPeriods.map(period => period.class_id))
  const filteredWeeks = allScope ? allSelectedWeeks : allSelectedWeeks.filter(week => {
    const period = selectedPeriodByClassId.get(week.class_id)
    if (period) return isWeekInPeriod(week, period)
    return !periodId && allPeriodsData != null && !classesWithPeriods.has(week.class_id)
  })

  const displayMap = buildWeekDisplayMap(
    allSelectedWeeks,
    allPeriods.filter((period) => selectedClassIds.includes(period.class_id)),
  )
  const weeks = filteredWeeks.filter(inEnrollment).map((week) => {
    const display = displayMap.get(week.id)
    return {
      ...week,
      display_label: display?.displayLabel ?? `${week.week_number}주차`,
      period_label: display?.periodLabel ?? null,
      period_week_number: display?.periodWeekNumber ?? null,
      class_period_id: display?.periodId ?? null,
    }
  })
  const weekIds = weeks.map((w) => w.id)
  // The legacy score table feeds the shared JSON, even when course metrics hide a grade.
  const visibleIds = new Set(weeks.filter(w => studentView || allowed(w.course_policy ?? null, 'parent')).map(w => w.id))
  const publishedWeekIds = weeks.filter(w => w.vocab_list_public !== false).map(w => w.id)

  // weekIds 만 있으면 되는 것들 — 서로 무관하므로 한 번에 던진다
  const emptyRows = <T,>() => Promise.resolve({ data: [] as T[] })
  const [
    { data: allWeekScores },
    { data: weekScores },
    { data: activeVocabTests },
    { data: vocabWords },
  ] = await Promise.all([
    visibleIds.size > 0
      ? supabase.from('week_score').select('week_id, reading_correct, vocab_correct').in('week_id', [...visibleIds])
      : emptyRows<{ week_id: string; reading_correct: number | null; vocab_correct: number | null }>(),
    weekIds.length > 0
      ? supabase
          .from('week_score')
          .select('*, vocab_retake_correct')
          .in('week_id', weekIds)
          .eq('student_id', student.id)
      : emptyRows<{ id: string }>(),
    weekIds.length > 0
      ? supabase
          .from('vocab_test')
          .select('id, week_id')
          .in('week_id', weekIds)
          .eq('is_active', true)
      : emptyRows<{ id: string; week_id: string }>(),
    publishedWeekIds.length > 0
      ? supabase
          .from('vocab_word')
          .select('id, week_id, number, passage_label, english_word, part_of_speech, correct_answer, synonyms, antonyms, derivatives, example_sentence, example_translation')
          .in('week_id', publishedWeekIds)
          .order('week_id')
          .order('number')
      : emptyRows<never>(),
  ])

  const scores = (weekScores ?? []) as (WeekScoreAverageRow & {id:string; homework_done:number|null})[]
  const scoreIds = scores.filter(s=>visibleIds.has(s.week_id)).map(s=>s.id)
  const reportScores = scores.map(s=>visibleIds.has(s.week_id) ? s : {
    id:s.id, week_id:s.week_id, homework_done:s.homework_done,
    reading_correct:null, vocab_correct:null, vocab_retake_correct:null, memo:null,
  })
  const activeVocabTestIds = (activeVocabTests ?? []).map((test) => test.id)

  // scoreIds·testIds 기반 — 역시 서로 무관
  const [
    { data: rawAnswers, error: answersError },
    { data: vocabAnswers },
    { data: activeVocabTestItems },
  ] = await Promise.all([
    scoreIds.length > 0
      ? supabase
        .from('student_answer')
        .select(`
          id, week_score_id, is_correct,
          student_answer, student_answer_text, ox_selection, ai_feedback, needs_review,
          exam_question(
            id, week_id, question_number, sub_label, source_section, source_question_number, display_order, passage_group, shared_passage,
            exam_type, question_style,
            correct_answer, correct_answer_text, explanation, question_text,
            question_stem, passage, choices,
            needs_source_image, source_image_reason, source_page, source_image_path
          )
        `)
        .in('week_score_id', scoreIds)
      : { data: [], error: null },
    scoreIds.length > 0
      ? supabase
          .from('student_vocab_answer')
          .select('id, week_score_id, is_correct, test_number, test_word, test_source, student_answer, retake_answer, retake_is_correct, vocab_word(id, week_id, number, passage_label, english_word, part_of_speech, correct_answer, synonyms, antonyms, derivatives, example_sentence, example_translation), vocab_word_variant(word, meaning, relation_type)')
          .in('week_score_id', scoreIds)
          .eq('is_correct', false)
      : emptyRows<never>(),
    activeVocabTestIds.length > 0
      ? supabase
          .from('vocab_test_item')
          .select('vocab_test_id, vocab_word_id, test_number, prompt_text, prompt_source')
          .in('vocab_test_id', activeVocabTestIds)
      : emptyRows<{ vocab_test_id: string; vocab_word_id: string; test_number: number | null; prompt_text: string | null; prompt_source: string | null }>(),
  ])

  const examQuestionIds = [...new Set(
    ((rawAnswers ?? []) as RawStudentAnswerRow[])
      .map((answer) => one(answer.exam_question)?.id)
      .filter(Boolean) as string[]
  )]
  const activeVocabTestIdSet = new Set(activeVocabTestIds)
  // 예문선택 오답 카드용: 두 후보(정답 + 오답)의 뜻. 오답 후보는 반의어 variant 또는 같은 주차 다른 단어라
  // 주차 내 variant·단어를 모아 "영어 → 뜻" 맵을 만든다 (선택형 문항이 있을 때만 조회)
  const choiceWordIds = (activeVocabTestItems ?? [])
    .filter((item) => activeVocabTestIdSet.has(item.vocab_test_id) && item.prompt_source === 'example_choice')
    .map((item) => item.vocab_word_id)
  const needChoiceMeanings = choiceWordIds.length > 0 && weekIds.length > 0

  // 문항 태그와 예문선택 뜻 조회는 서로 무관 — 마지막 배치로 한 번에
  const [{ data: questionTags }, { data: weekWords }, { data: weekVariants }, conceptReviews] = await Promise.all([
    examQuestionIds.length > 0
      ? supabase
          .from('exam_question_tag')
          .select('exam_question_id, concept_tag(id, name, concept_category_id, concept_category(id, name))')
          .in('exam_question_id', examQuestionIds)
      : emptyRows<never>(),
    needChoiceMeanings
      ? supabase.from('vocab_word').select('english_word, correct_answer').in('week_id', weekIds)
      : emptyRows<{ english_word: string; correct_answer: string | null }>(),
    needChoiceMeanings
      ? supabase.from('vocab_word_variant').select('word, meaning, vocab_word!inner(week_id)').in('vocab_word.week_id', weekIds)
      : emptyRows<{ word: string; meaning: string | null }>(),
    loadConceptReviews(supabase, examQuestionIds),
  ])

  const tagsByQuestionId = new Map<string, { concept_tag: { id: string; name: string; category_id: string | null; category_name: string | null } | null }[]>()
  for (const row of (questionTags ?? []) as QuestionTagRow[]) {
    const qid = row.exam_question_id
    const list = tagsByQuestionId.get(qid) ?? []
    const rawTag = one(row.concept_tag)
    const rawCat = rawTag ? one(rawTag.concept_category) : null
    list.push({ concept_tag: rawTag ? {
      id: rawTag.id,
      name: rawTag.name,
      category_id: rawTag.concept_category_id ?? null,
      category_name: rawCat?.name ?? null,
    } : null })
    tagsByQuestionId.set(qid, list)
  }

  if (answersError) console.error('[share] student_answer query error:', answersError)

  const studentAnswers = ((rawAnswers ?? []) as RawStudentAnswerRow[]).map((answer) => {
    const eq = one(answer.exam_question)
    return {
      ...answer,
      exam_question: eq
        ? { ...eq, concept_review: conceptReviews.get(eq.id) ?? null, exam_question_tag: tagsByQuestionId.get(eq.id) ?? [] }
        : null,
    }
  })

  const vocabTestItemByWordId = new Map(
    (activeVocabTestItems ?? [])
      .filter((item) => activeVocabTestIdSet.has(item.vocab_test_id))
      .map((item) => [item.vocab_word_id, item])
  )

  const wordMeaningByEnglish = new Map<string, string>()
  for (const w of (weekWords ?? []) as { english_word: string; correct_answer: string | null }[]) {
    if (w.correct_answer) wordMeaningByEnglish.set(w.english_word.trim().toLowerCase(), w.correct_answer)
  }
  for (const v of (weekVariants ?? []) as { word: string; meaning: string | null }[]) {
    // variant 뜻이 있으면 우선 (반의어는 vocab_word 에 없음)
    if (v.meaning) wordMeaningByEnglish.set(v.word.trim().toLowerCase(), v.meaning)
  }
  /** 굴절형 표면형(includes)으로도 뜻을 찾을 수 있게 원형 후보를 몇 개 시도 */
  const meaningOf = (english: string | null | undefined): string | null => {
    if (!english) return null
    const w = english.trim().toLowerCase()
    const candidates = [w]
    for (const suffix of ['ing', 'ed', 'es', 's', 'd']) {
      if (w.endsWith(suffix) && w.length > suffix.length + 1) {
        const stem = w.slice(0, -suffix.length)
        candidates.push(stem, `${stem}e`)
        if (stem.endsWith('i')) candidates.push(`${stem.slice(0, -1)}y`)
        if (stem.length > 1 && stem[stem.length - 1] === stem[stem.length - 2]) candidates.push(stem.slice(0, -1))
      }
    }
    for (const c of candidates) {
      const m = wordMeaningByEnglish.get(c)
      if (m) return m
    }
    return null
  }

  const displayVocabAnswers = ((vocabAnswers ?? []) as {
    test_number: number | null
    test_word: string | null
    test_source: string | null
    vocab_word: { id: string; english_word?: string; correct_answer?: string | null; example_sentence?: string | null } | { id: string; english_word?: string; correct_answer?: string | null; example_sentence?: string | null }[] | null
    vocab_word_variant?: { word: string; meaning: string | null; relation_type: string } | { word: string; meaning: string | null; relation_type: string }[] | null
  }[]).map((answer) => {
    const vocabWord = one(answer.vocab_word)
    const variant = one(answer.vocab_word_variant)
    const testItem = vocabWord ? vocabTestItemByWordId.get(vocabWord.id) : null
    const testSource = variant?.relation_type ?? answer.test_source ?? testItem?.prompt_source ?? null
    const isExample = testSource === 'example' || testSource === 'example_meaning' || testSource === 'example_choice'
    // 예문빈칸/선택은 정답이 영어 표면형. 원문과 시험지 문장을 비교해 역산한다
    let exampleAnswer: string | null = null
    let choiceMeanings: [string | null, string | null] | null = null
    if (testSource === 'example') {
      exampleAnswer = extractBlankAnswer(vocabWord?.example_sentence, testItem?.prompt_text) ?? vocabWord?.english_word ?? null
    } else if (testSource === 'example_choice') {
      const index = extractChoiceAnswerIndex(vocabWord?.example_sentence, testItem?.prompt_text)
      const options = parseChoiceOptions(testItem?.prompt_text)
      exampleAnswer = (index !== null && options ? options[index] : null) ?? vocabWord?.english_word ?? null
      if (options) {
        // 정답 후보의 뜻은 단어 자체의 뜻을 우선 사용 (variant 맵보다 정확)
        choiceMeanings = [
          index === 0 ? (vocabWord?.correct_answer ?? meaningOf(options[0])) : meaningOf(options[0]),
          index === 1 ? (vocabWord?.correct_answer ?? meaningOf(options[1])) : meaningOf(options[1]),
        ]
      }
    }
    return {
      ...answer,
      vocab_word: vocabWord && variant?.meaning
        ? { ...vocabWord, correct_answer: variant.meaning }
        : vocabWord,
      test_number: answer.test_number ?? testItem?.test_number ?? null,
      test_word: isExample
        ? (answer.test_word ?? vocabWord?.english_word ?? null)
        : (variant?.word ?? answer.test_word ?? testItem?.prompt_text ?? null),
      test_source: testSource,
      test_prompt: isExample ? (testItem?.prompt_text ?? null) : null,
      example_answer: exampleAnswer,
      choice_meanings: choiceMeanings,
    }
  })

  const weekById = new Map(weeks.map((w) => [w.id, w]))
  const classAverages: Record<string, { readingRate: number | null; vocabRate: number | null }> = {}
  for (const weekId of visibleIds) {
    const w = weekById.get(weekId)
    if (!w) continue
    const wScores = ((allWeekScores ?? []) as WeekScoreAverageRow[]).filter((s) => s.week_id === weekId)
    const rRates = wScores.filter((s) => s.reading_correct !== null && w.reading_total > 0)
      .map((s) => (s.reading_correct! / w.reading_total) * 100)
    const vRates = wScores.filter((s) => s.vocab_correct !== null && w.vocab_total > 0)
      .map((s) => (s.vocab_correct! / w.vocab_total) * 100)
    classAverages[weekId] = {
      readingRate: rRates.length > 0 ? Math.round(rRates.reduce((a: number, b: number) => a + b, 0) / rRates.length) : null,
      vocabRate: vRates.length > 0 ? Math.round(vRates.reduce((a: number, b: number) => a + b, 0) / vRates.length) : null,
    }
  }

  const currentPeriod = selectedPeriods[0]
  const contextClass = classes.length === 1 ? classes[0] : null
  const studentForShare = {
    id:student.id, name:student.name,
    school: contextClass?.school_name ?? student.school,
    grade: contextClass?.grade_level ? `${contextClass.grade_level}학년` : student.grade,
  }

  return NextResponse.json({
    student: studentForShare,
    classes,
    currentPeriod: currentPeriod ? {
      id: currentPeriod.id,
      class_id: currentPeriod.class_id,
      label: currentPeriod.label,
      start_date: currentPeriod.start_date,
      end_date: currentPeriod.end_date,
      is_current: currentPeriod.is_current,
    } : null,
    periodOptions,
    weeks: weeks.map(w=>({
      id:w.id, class_id:w.class_id, week_number:w.week_number, start_date:w.start_date,
      reading_total:w.reading_total, vocab_total:w.vocab_total, homework_total:w.homework_total,
      display_label:w.display_label, period_label:w.period_label, period_week_number:w.period_week_number,
      class_period_id:w.class_period_id, vocab_list_public:w.vocab_list_public,
    })),
    weekScores: reportScores,
    studentAnswers,
    vocabAnswers: displayVocabAnswers,
    vocabWords: vocabWords ?? [],
    attendance,
    clinicAttendance,
    classAverages,
  })
}
