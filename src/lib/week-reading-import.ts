import { weekAnswerContractIssues, normalizeNewCorrectionKey } from './week-answer-contract'
import { regionPixels, validSourceRegion } from './source-region'
import type { SupabaseServerClient } from '@/lib/api'
import { normalizeParsedAnswerShape } from '@/lib/parsed-answer-normalize'
import { parseAnswerSheetRanged } from '@/lib/anthropic'
import type { ParsedAnswer, SourceBBox, TagCategory } from '@/lib/anthropic'
import { normalizeFindErrorKeyText } from '@/lib/find-error-grading'

import { type PipelineFile, type SkippedRange } from '@/lib/llm/pipeline'
import type { TaskCallOptions } from '@/lib/llm/client'
import { coerceQuestionNumber } from '@/lib/llm/postprocess'
import { weekTargetIssues, type WeekQuestionTarget } from '@/lib/week-question-inventory'

export type MatchTagId = (questionType: string | null, questionStyle?: string | null) => string | null

export type TagListEntry = { id: string; name: string; categoryName: string | null }

export type TeacherTagContext = {
  tagList: TagListEntry[]
  tagCategories: TagCategory[]
}

export type ReadingImportOutcome = {
  questions_parsed: number
  students_regraded: number
  subjective_grading_failed?: boolean
  /** 재파싱 결과에서 사라져 지운 문항 수 */
  questions_deleted?: number
  /** 그와 함께 지워진 학생 답안 수 */
  answers_deleted?: number
}

export type ProblemSheetUploadInput = {
  role?: 'combined' | 'questions' | 'answers'
  fileData?: string
  storagePath?: string
  mimeType: string
  fileName?: string
  pageOffset?: number
}

/** 파일 데이터 없는 입력(storagePath 만 있는 것)은 파이프라인에 넣기 전에 resolve 돼 있어야 한다 */
function toPipelineFiles(files: ProblemSheetUploadInput[]): PipelineFile[] {
  return files.map((file) => {
    if (!file.fileData) throw new Error('업로드 파일 데이터를 읽지 못했습니다.')
    return { fileData: file.fileData, mimeType: file.mimeType, fileName: file.fileName, pageOffset: file.pageOffset }
  })
}

function coerceCorrectAnswer(value: unknown): number {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return Math.trunc(value)
  }

  if (typeof value === 'string') {
    const match = value.match(/\d+/)
    if (!match) return 0
    const parsed = Number.parseInt(match[0], 10)
    return Number.isFinite(parsed) ? parsed : 0
  }

  return 0
}

function normalizeSourceBBox(value: unknown): SourceBBox | null {
  if (!value || typeof value !== 'object') return null
  const candidate = value as Partial<Record<keyof SourceBBox, unknown>>
  const x = typeof candidate.x === 'number' ? candidate.x : Number(candidate.x)
  const y = typeof candidate.y === 'number' ? candidate.y : Number(candidate.y)
  const width = typeof candidate.width === 'number' ? candidate.width : Number(candidate.width)
  const height = typeof candidate.height === 'number' ? candidate.height : Number(candidate.height)

  if (![x, y, width, height].every(Number.isFinite)) return null
  if (width <= 0 || height <= 0) return null
  if (x >= 1 || y >= 1 || x + width <= 0 || y + height <= 0) return null

  const left = Math.max(0, Math.min(1, x))
  const top = Math.max(0, Math.min(1, y))
  const right = Math.max(left, Math.min(1, x + width))
  const bottom = Math.max(top, Math.min(1, y + height))
  if (right - left <= 0.01 || bottom - top <= 0.01) return null

  return {
    x: left,
    y: top,
    width: right - left,
    height: bottom - top,
  }
}

function shouldStoreSourceImage(question: Pick<ParsedAnswer, 'needs_source_image' | 'source_image_reason'>): boolean {
  const reason = question.source_image_reason?.toLowerCase() ?? ''
  return question.needs_source_image === true &&
    ['table', 'chart', 'diagram', 'layout', 'image'].includes(reason)
}

function stripUnderlineMarkup(text: string): string {
  return text.replace(/<u>([\s\S]*?)<\/u>/g, '$1')
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function stripChoiceMarker(choice: string): string {
  return stripUnderlineMarkup(choice)
    .replace(/\*\*/g, '')
    .replace(/^\s*(?:\d+[.)]\s*)?[①②③④⑤⑥⑦⑧⑨⑩]?\s*/, '')
    .trim()
}

function underlinePassageChoices(text: string, choices: string[]): string {
  let next = text
  for (let index = 0; index < choices.length; index += 1) {
    const word = stripChoiceMarker(choices[index])
    if (!word) continue
    const circled = ['①', '②', '③', '④', '⑤', '⑥', '⑦', '⑧', '⑨', '⑩'][index]
    if (!circled) continue

    const plainPattern = new RegExp(`(${escapeRegExp(circled)}\\s*)(?!<u>)(${escapeRegExp(word)})(?!</u>)`, 'g')
    next = next.replace(plainPattern, `$1<u>$2</u>`)
  }
  return next
}

function isCircledChoiceLine(line: string): boolean {
  return /^\s*(?:[①②③④⑤⑥⑦⑧⑨⑩]|\d+[.)])\s*\S/.test(line)
}

/**
 * 해설지형(question_text 단일 컬럼)용 밑줄 자동 부착 안전망.
 * "밑줄 친 낱말" 유형이고 하단에 선지 목록(①… 줄)이 있으면, 지문 속 `① word` 에 <u> 를 붙인다.
 * 선지 목록 줄 자체에는 붙이지 않는다. 밑줄 구간 정보가 없는 유형(지문 내 ① 마커만 있고
 * 선지 목록이 없는 어법형)은 복원 불가라 그대로 둔다. 멱등 (이미 <u> 면 다시 안 감쌈).
 * 문제지형은 파싱 단계에서 normalizeQuestionVisualMarkup 이 같은 일을 한다.
 */
export function applyUnderlineMarkupToQuestionText(questionText: string): string {
  const asksUnderlinedWord = /밑줄\s*친|낱말의\s*쓰임|문맥상\s*낱말/.test(questionText)
  if (!asksUnderlinedWord) return questionText

  const lines = questionText.split('\n')
  const choices = lines.filter((line) => isCircledChoiceLine(line)).map((line) => line.trim())
  if (choices.length < 2) return questionText

  return lines
    .map((line) => (isCircledChoiceLine(line) ? line : underlinePassageChoices(line, choices)))
    .join('\n')
}

/**
 * 위 안전망의 구조화 필드(question_stem/passage)판.
 * 해설지형도 이제 조각 필드를 채우고, 화면은 조각이 있으면 그쪽을 우선해서 그린다.
 * question_text 에만 밑줄을 붙이면 화면에서는 밑줄이 사라진다 — 같은 규칙을 조각에도 적용한다.
 */
export function applyUnderlineMarkupToParts<T extends {
  question_text?: string | null
  question_stem?: string | null
  passage?: string | null
  choices?: string[] | null
}>(answer: T): T {
  if (!answer.question_stem?.trim() && !answer.passage?.trim()) return answer

  const asksUnderlinedWord = /밑줄\s*친|낱말의\s*쓰임|문맥상\s*낱말/.test(
    answer.question_stem ?? answer.question_text ?? ''
  )
  if (!asksUnderlinedWord) return answer

  const choices = (answer.choices ?? []).filter((choice) => choice.trim())
  if (choices.length < 2) return answer

  const mark = (text: string) => text.split('\n')
    .map((line) => (isCircledChoiceLine(line) ? line : underlinePassageChoices(line, choices)))
    .join('\n')

  return {
    ...answer,
    question_stem: answer.question_stem ? mark(answer.question_stem) : answer.question_stem,
    passage: answer.passage ? mark(answer.passage) : answer.passage,
  }
}

export async function fetchTeacherTagContext(
  supabase: SupabaseServerClient,
  teacherId: string | null,
): Promise<TeacherTagContext> {
  if (!teacherId) {
    return { tagList: [], tagCategories: [] }
  }

  const tagList: TagListEntry[] = []
  const tagCategories: TagCategory[] = []

  const { data: categories } = await supabase
    .from('concept_category')
    .select('id, name')
    .eq('teacher_id', teacherId)
    .eq('exam_scope', 'legacy')
    .order('sort_order')

  const { data: tags } = await supabase
    .from('concept_tag')
    .select('id, name, concept_category_id')
    .eq('teacher_id', teacherId)
    .eq('exam_scope', 'legacy')
    .order('sort_order')

  const categoryNameById = new Map((categories ?? []).map((category) => [category.id, category.name]))

  for (const tag of tags ?? []) {
    tagList.push({
      id: tag.id,
      name: tag.name,
      categoryName: tag.concept_category_id ? categoryNameById.get(tag.concept_category_id) ?? null : null,
    })
  }

  for (const category of categories ?? []) {
    const categoryTags = (tags ?? [])
      .filter((tag) => tag.concept_category_id === category.id)
      .map((tag) => tag.name)
    if (categoryTags.length > 0) {
      tagCategories.push({ categoryName: category.name, tags: categoryTags })
    }
  }

  return { tagList, tagCategories }
}

/** 텍스트 답안을 받는 형식 — 서술형 카테고리 태그가 붙어야 하는 문항 */
const SUBJECTIVE_QUESTION_STYLES = new Set(['subjective', 'find_error'])

/**
 * 서술형 카테고리 판별. 카테고리에 플래그 컬럼이 없어 이름으로 본다.
 * (시드 기본값이 '서술형 유형'. 강사가 카테고리명에서 '서술형'을 빼면 판별이 깨진다.)
 */
function isSubjectiveCategory(categoryName: string | null): boolean {
  return !!categoryName && categoryName.includes('서술형')
}

/**
 * AI가 반환하는 question_type은 태그 '이름'뿐이라 카테고리를 알 수 없다.
 * 그런데 '어법'·'어휘'·'빈칸'은 독해 유형과 서술형 유형 양쪽에 같은 이름으로 존재한다.
 * 이름만으로 첫 번째를 집으면 sort_order가 낮은 서술형 쪽이 항상 이겨서,
 * 객관식 수능 문항이 서술형으로 분류돼 왔다. 문항 형식으로 갈라준다.
 */
export function createTagMatcher(tagList: TagListEntry[]): MatchTagId {
  const normalize = (value: string) => value.replace(/\s/g, '').toLowerCase()

  return (questionType: string | null, questionStyle: string | null = null) => {
    if (!questionType) return null

    const exact = tagList.filter((tag) => tag.name === questionType)
    const normalizedQuestionType = normalize(questionType)
    const candidates = exact.length > 0
      ? exact
      : tagList.filter((tag) => normalize(tag.name) === normalizedQuestionType)

    if (candidates.length === 0) return null
    if (candidates.length === 1) return candidates[0].id

    // 이름이 겹치면 문항 형식으로 고른다. 한쪽밖에 없으면(예: '요약문'은 서술형에만
    // 존재) 억지로 버리지 않고 그대로 쓴다 — 태그를 잃는 것보다 낫다.
    const wantSubjective = SUBJECTIVE_QUESTION_STYLES.has(questionStyle ?? '')
    const preferred = candidates.filter(
      (tag) => isSubjectiveCategory(tag.categoryName) === wantSubjective,
    )
    return (preferred[0] ?? candidates[0]).id
  }
}

export function normalizeParsedAnswers(parsedAnswers: ParsedAnswer[], validateNew = false): ParsedAnswer[] {
  const sanitized = parsedAnswers
    .map((answer) => {
      const questionNumber = coerceQuestionNumber(answer.question_number)
      if (!questionNumber) return null

      // find_error 정답키는 "기호:수정어" 규격으로 정규화 (기호 표기·화살표 이탈 흡수)
      const correctAnswerText = answer.question_style === 'find_error'
        ? (validateNew ? normalizeNewCorrectionKey(answer.correct_answer_text) : normalizeFindErrorKeyText(answer.correct_answer_text)) ?? answer.correct_answer_text
        : answer.correct_answer_text

      // 번호·소문항·find_error 키를 먼저 잡고, 그 위에서 형태(빈 값·선지 기호·정답키 표기)를
      // canonical form 으로 맞춘다 — 프롬프트 편차는 여기서 끝나고 컬럼엔 한 형태만 들어간다.
      return normalizeParsedAnswerShape({
        ...answer,
        question_number: questionNumber,
        correct_answer: coerceCorrectAnswer(answer.correct_answer),
        correct_answer_text: correctAnswerText,
        sub_label: answer.sub_label ? String(answer.sub_label).trim() || null : null,
      })
    })
    .filter((answer): answer is ParsedAnswer => answer !== null)

  const grouped = new Map<number, ParsedAnswer[]>()
  for (const answer of sanitized) {
    const arr = grouped.get(answer.question_number) ?? []
    arr.push(answer)
    grouped.set(answer.question_number, arr)
  }

  const normalized: ParsedAnswer[] = []
  for (const [, group] of grouped) {
    // The inventory already decided the independently graded leaves. Do not collapse
    // equal objective keys or rename labels: that could hide missing siblings.
    if (group.some((answer) => answer.inventory_sub_labels)) {
      normalized.push(...group)
      continue
    }
    const collapsed = collapseSplitObjectiveQuestion(group)
    if (collapsed) {
      normalized.push(collapsed)
      continue
    }

    const hasFindError = group.some((g) => g.question_style === 'find_error')
    if (group.length === 1 || hasFindError) {
      normalized.push(...group)
      continue
    }

    const sorted = [...group].sort((x, y) => (x.sub_label ?? '').localeCompare(y.sub_label ?? ''))
    const alphabet = 'abcdefghijklmnopqrstuvwxyz'
    sorted.forEach((item, index) => {
      normalized.push({ ...item, sub_label: alphabet[index] })
    })
  }

  return normalized
}

/** 여러 행을 한 행으로 합칠 때, 비어 있는 칸을 형제 행에서 채운다 */
function mergeSplitRows(group: ParsedAnswer[]): ParsedAnswer {
  const len = (v: string | null | undefined) => (v ?? '').length
  // 지문이 가장 긴 행을 뼈대로 — 조합 선택형은 한쪽에만 지문이 실리는 경우가 많다
  const base = [...group].sort((a, b) => len(b.question_text) - len(a.question_text))[0]
  const firstOf = <K extends keyof ParsedAnswer>(key: K): ParsedAnswer[K] =>
    (group.find((row) => {
      const v = row[key]
      return typeof v === 'string' ? v.trim().length > 0 : v !== null && v !== undefined
    })?.[key] ?? base[key])

  return {
    ...base,
    sub_label: null,
    question_type: firstOf('question_type'),
    explanation: firstOf('explanation'),
    question_stem: firstOf('question_stem'),
    // 선지도 형제 행에서 채운다 — base 는 "지문이 가장 긴 행" 이라 선지가 다른 행에 실려 있으면
    // ...base 만으로는 통째로 유실된다 (조합 선택형에서 지문·선지가 갈려 오는 경우)
    choices: firstOf('choices'),
    passage: firstOf('passage'),
  }
}

function collapseSplitObjectiveQuestion(group: ParsedAnswer[]): ParsedAnswer | null {
  if (group.length < 2) return null

  // ── 조합 선택형(요약문 (A)(B), 보기 묶음형)을 소문항으로 쪼갠 경우 ──────────
  //
  // 판정: 전부 objective 인데 정답 번호가 한 종류뿐.
  // 학생은 ①~⑤ 중 하나만 고르므로 **독립된 소문항 둘이 같은 번호를 정답으로 가질 수 없다.**
  // 논리적으로 불가능한 상태라 휴리스틱이 아니라 확정이다.
  // (진짜 어법 'n개 고르' 는 정답이 ②④ 처럼 서로 다르므로 여기 안 걸린다)
  //
  // 아래 기존 분기처럼 텍스트 모양(looksLikeSummaryBlankObjective)을 보지 않는다.
  // 모양을 가정한 방어는 실제 LLM 출력과 어긋나면 그대로 무력화된다 —
  // 아래 분기가 'objective 1개 + subjective 몇 개' 만 상정하는 바람에
  // 실제로 나온 'objective 2개' 형태를 몇 달간 놓쳤다.
  const allObjective = group.every(
    (answer) => answer.question_style === 'objective' && answer.correct_answer >= 1 && answer.correct_answer <= 5,
  )
  if (allObjective) {
    const distinct = new Set(group.map((answer) => answer.correct_answer))
    return distinct.size === 1 ? mergeSplitRows(group) : null
  }

  const objectiveAnswers = group.filter(
    (answer) => answer.question_style === 'objective' && answer.correct_answer >= 1 && answer.correct_answer <= 5,
  )
  if (objectiveAnswers.length !== 1) return null

  const objective = objectiveAnswers[0]
  const nonObjectiveAnswers = group.filter((answer) => answer !== objective)
  if (!nonObjectiveAnswers.every((answer) => answer.question_style === 'subjective')) return null

  const text = [
    objective.question_text,
    objective.explanation,
    ...nonObjectiveAnswers.flatMap((answer) => [
      answer.question_text,
      answer.correct_answer_text,
      answer.explanation,
      answer.grading_criteria,
    ]),
  ]
    .filter(Boolean)
    .join('\n')

  if (!looksLikeSummaryBlankObjective(text)) return null

  return {
    ...objective,
    sub_label: null,
  }
}

function looksLikeSummaryBlankObjective(text: string): boolean {
  const normalized = text.replace(/\s+/g, ' ')

  const hasBlankLabels =
    /\(\s*A\s*\)/i.test(normalized) &&
    /\(\s*B\s*\)/i.test(normalized)
  const hasChoiceMarker = /[①②③④⑤]/.test(normalized) || /(?:^|\s)[1-5][.)]\s+\S/.test(normalized)
  const asksBestChoice =
    /가장\s*적절한\s*것/.test(normalized) ||
    /가장\s*알맞은\s*것/.test(normalized) ||
    /들어갈\s*말/.test(normalized)

  return hasBlankLabels && hasChoiceMarker && asksBestChoice
}

/**
 * 청크 단위 보정: 번호 coerce, 스타일 정규화, source_page 를 원본 문서 기준으로 (pageOffset 반영), bbox 검증.
 * 해설지형·문제지형 공용 — 청크가 1개(whole)면 pageOffset 0 이라 그대로 통과한다.
 */
function normalizeSourceFieldsForChunk<T extends {
  question_number: unknown
  source_page?: number | null
  source_bbox?: SourceBBox | null
}>(items: T[], file: PipelineFile): T[] {
  const result: T[] = []
  for (const item of items) {
    const questionNumber = coerceQuestionNumber(item.question_number)
    if (!questionNumber) continue
    const localSourcePage = coerceQuestionNumber(item.source_page)
    result.push({
      ...item,
      question_number: questionNumber,
      source_page: localSourcePage ? (file.pageOffset ?? 0) + localSourcePage : null,
      source_bbox: normalizeSourceBBox(item.source_bbox),
    })
  }
  return result
}

/**
 * 해설지통합형 출력 범위 분할: 번호 발견 콜(캐시 예열 겸) → 번호 그룹 병렬 파싱 → 병합.
 * 문서를 자르지 않으므로 경계 탐지·백지 슬라이스 폴백이 불필요하고, 매 콜 문서 전체를 보므로
 * 구역·원본 번호·소문항 목록을 기준으로 파싱한 뒤 정규화 후에도 전체 목록을 대조한다.
 */
export async function parseAnswerSheetDocumentRanged(
  files: ProblemSheetUploadInput[],
  tagCategories: TagCategory[] = [],
  options: TaskCallOptions & { validateAnswerContract?: boolean } = {},
): Promise<{ answers: ParsedAnswer[]; discoveredNumbers: number[]; skippedNumbers: number[] }> {
  if (!files.length || files.some((file) => !file.fileData)) {
    throw new Error('업로드 파일 데이터를 읽지 못했습니다.')
  }
  // 파일 1~N개 (통합형 1개 / 시험지+해설지 세트 / 낱장 사진 묶음) — 순서대로 전부 첨부
  const result = await parseAnswerSheetRanged(
    files.map((file) => ({ fileData: file.fileData!, mimeType: file.mimeType, role: file.role })), tagCategories, options)

  const [pipelineFile] = toPipelineFiles(files)
  let answers: ParsedAnswer[] = normalizeSourceFieldsForChunk(result.items, pipelineFile)
    .map((answer) => ({
      ...answer,
      needs_source_image: shouldStoreSourceImage(answer),
      source_image_reason: answer.source_image_reason ?? null,
    }))
  answers = normalizeParsedAnswers(answers, options.validateAnswerContract)
    .map((answer) => applyUnderlineMarkupToParts(answer.question_text
      ? { ...answer, question_text: applyUnderlineMarkupToQuestionText(answer.question_text) }
      : answer))
  for (const answer of result.items) {
    if (!answer.inventory_sub_labels || !answer.source_section || !answer.source_question_number) continue
    const target: WeekQuestionTarget = { section: answer.source_section, number: answer.source_question_number,
      question_number: answer.question_number, sub_labels: answer.inventory_sub_labels,
      display_order: answer.display_order ?? 0, passage_group: answer.passage_group ?? null }
    const issues = weekTargetIssues(target, answers.filter((a) => a.question_number === target.question_number))
    if (issues.length) throw new Error(`정규화 후 문항 누락 검증 실패: ${issues.join(', ')}`)
  }
  if (options.validateAnswerContract) {
    const issues = weekAnswerContractIssues(answers)
    if (issues.length) throw new Error(`정규화 후 답안 형식 검증 실패: ${issues.join(', ')}`)
  }
  return { answers, discoveredNumbers: result.discoveredNumbers, skippedNumbers: result.skippedNumbers }
}

/**
 * 해설지형 진입점: 목록 검증 → 문항별 파싱 → 소문항까지 검증.
 * 누락 시 저장 전에 실패하며, 검증 없는 통짜 파싱으로 우회하지 않는다.
 */
export async function parseAnswerSheetDocument(
  files: ProblemSheetUploadInput[],
  tagCategories: TagCategory[] = [],
  options: TaskCallOptions & { validateAnswerContract?: boolean } = {},
): Promise<{ answers: ParsedAnswer[]; skipped: SkippedRange[]; skippedQuestionNumbers?: number[] }> {
  // A whole-document fallback has no independent inventory and can silently
  // accept the same partial result. Propagate coverage failures to the caller.
  const ranged = await parseAnswerSheetDocumentRanged(files, tagCategories, options)
  return { answers: ranged.answers, skipped: [], skippedQuestionNumbers: ranged.skippedNumbers }
}

export async function saveWeekAnswerSheetFile(
  supabase: SupabaseServerClient,
  weekId: string,
  fileData: string,
  mimeType: string,
  fileName?: string,
) {
  try {
    const originalName = (fileName as string | undefined)
      ?.replace(/[^\x00-\x7F]/g, '_')
      .replace(/[/\\?%*:|"<>\s]/g, '_')
      .replace(/_+/g, '_')
      ?? `${weekId}.bin`

    // Keep each import's original independently of other weeks or repeated filenames.
    const safeName = `${weekId}/${crypto.randomUUID()}-${originalName}`

    const fileBuffer = Buffer.from(fileData, 'base64')
    const { error: storageErr } = await supabase.storage
      .from('answer-sheets')
      .upload(safeName, fileBuffer, { contentType: mimeType, upsert: false })

    if (storageErr) {
      throw new Error(`원본 PDF 저장 실패: ${storageErr.message}`)
    }

    const { error: linkError } = await supabase.from('week').update({ answer_sheet_path: safeName }).eq('id', weekId)
    if (linkError) throw new Error(`원본 PDF 연결 실패: ${linkError.message}`)
  } catch (error) {
    console.error('[week-reading-import] storage save failed:', error)
    // Stop before question synchronization; retaining an older PDF would misidentify the new questions.
    throw error
  }
}

export type GenerateSourceImageQuestion = {
  id: string
  source_page: number | null
  source_bbox: SourceBBox | null
}

/**
 * unpdf 가 번들한 pdfjs 는 modern 빌드라 `ArrayBuffer.prototype.transferToFixedLength`(Node 21+)를
 * 폰트 치환에서 그대로 쓴다. Node 20 에서는 이게 없어서 렌더가 조용히 실패하고 **백지 PNG** 가 나온다
 * (throw 하지 않고 "ignoring errors during GetOperatorList" 경고만 남는다 — 2026-08-25 실측).
 * 런타임 Node 가 20 일 수 있는 한 가드가 필요하다. 호출부가 항상 길이를 넘기므로 잘라 복사하면 충분하다.
 */
function ensureArrayBufferTransferPolyfill() {
  const proto = ArrayBuffer.prototype as ArrayBuffer & {
    transferToFixedLength?: (length?: number) => ArrayBuffer
  }
  if (typeof proto.transferToFixedLength === 'function') return
  proto.transferToFixedLength = function (this: ArrayBuffer, length?: number) {
    const size = length ?? this.byteLength
    const out = new ArrayBuffer(size)
    new Uint8Array(out).set(new Uint8Array(this, 0, Math.min(size, this.byteLength)))
    return out
  }
}

/**
 * PDF 한 페이지를 PNG 으로 렌더한다.
 * pdfjs-dist 를 직접 쓰면 Node 에서 fake worker 경로로 빠지면서 `pdf.worker.mjs` 를 런타임에 파일로
 * import 하는데, (1) 그 경로가 문자열 조합이라 Vercel 파일 트레이싱이 못 보고, (2) 같은 프로세스에서
 * unpdf 가 먼저 돌면 unpdf 가 심어둔 `globalThis.pdfjsWorker`(pdfjs 5.4)를 pdfjs-dist(5.6)가 집어가
 * "API version does not match Worker version" 으로 죽는다. 이 파일은 위쪽에서 unpdf 로 텍스트를 뽑으므로
 * 정확히 그 순서다. unpdf 로 통일하면 둘 다 사라진다.
 */
export async function renderPdfPageToPng(
  fileData: string,
  pageNumber: number,
): Promise<{ buffer: Buffer; width: number; height: number }> {
  ensureArrayBufferTransferPolyfill()

  const { renderPageAsImage } = await import('unpdf')
  const canvas = await import('@napi-rs/canvas')
  // Text extraction can initialize PDF.js with a placeholder DOMMatrix. A
  // transparency group passes that object to native Path2D and needs a real matrix.
  if (!globalThis.DOMMatrix || !('a' in globalThis.DOMMatrix.prototype)) {
    Object.defineProperty(globalThis, 'DOMMatrix', { value: canvas.DOMMatrix, writable: true, configurable: true })
  }
  const rendered = await renderPageAsImage(
    new Uint8Array(Buffer.from(fileData, 'base64')),
    pageNumber,
    { canvasImport: async () => canvas, scale: 1.5 },
  )

  // 크롭 bbox 는 0~1 상대좌표라 픽셀 환산에 실제 렌더 크기가 필요하다. 페이지당 한 번만 읽어 재사용한다.
  const buffer = Buffer.from(rendered)
  const sharp = (await import('sharp')).default
  const { width, height } = await sharp(buffer).metadata()
  if (!width || !height) throw new Error('렌더된 페이지 크기를 읽지 못했습니다.')

  return { buffer, width, height }
}

async function cropSourceImage(
  renderedPage: { buffer: Buffer; width: number; height: number },
  sourceBBox: SourceBBox | null,
): Promise<Buffer> {
  if (!sourceBBox) return renderedPage.buffer

  if (!validSourceRegion(sourceBBox)) return renderedPage.buffer
  const crop = regionPixels(sourceBBox, renderedPage.width, renderedPage.height)

  if (crop.width < 24 || crop.height < 24) return renderedPage.buffer

  try {
    const sharp = (await import('sharp')).default
    return await sharp(renderedPage.buffer)
      .extract(crop)
      .png()
      .toBuffer()
  } catch (error) {
    console.warn('[week-reading-import] source image crop failed, using full page:', error)
    return renderedPage.buffer
  }
}

export async function generateSourceImageForQuestion(
  supabase: SupabaseServerClient,
  weekId: string,
  fileData: string,
  question: GenerateSourceImageQuestion,
): Promise<{ storagePath: string | null; error: string | null }> {
  if (!question.source_page) {
    return { storagePath: null, error: 'source_page가 없습니다.' }
  }

  try {
    const renderedPage = await renderPdfPageToPng(fileData, question.source_page)
    const pngBuffer = await cropSourceImage(renderedPage, question.source_bbox)
    const suffix = question.source_bbox ? 'crop' : 'page'
    const storagePath = `source-images/${weekId}/${question.id}-p${question.source_page}-${suffix}.png`
    const { error: uploadError } = await supabase.storage
      .from('answer-sheets')
      .upload(storagePath, pngBuffer, { contentType: 'image/png', upsert: true })

    if (uploadError) {
      return { storagePath: null, error: uploadError.message }
    }

    const { error: updateError } = await supabase
      .from('exam_question')
      .update({ source_image_path: storagePath })
      .eq('id', question.id)

    if (updateError) {
      return { storagePath: null, error: updateError.message }
    }

    return { storagePath, error: null }
  } catch (error) {
    return { storagePath: null, error: error instanceof Error ? error.message : '원본 이미지 생성 실패' }
  }
}
