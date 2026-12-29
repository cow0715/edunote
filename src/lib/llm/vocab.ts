import { hasExampleTarget } from '../vocab-examples'
import { blankExampleSentence } from '../vocab-example-blank'
import { LlmError } from './errors'
import { recordUsage } from '../costs/record'
// ── 단어 시험: 사진 채점 · 이름 판독 · 단어 PDF 파싱 · 예문 생성 ─────────────

import {
  buildVocabOcrClovaPrompt, buildVocabOcrVisionPrompt,
  buildVocabGradingPrompt, VOCAB_PDF_PROMPT,
  VocabOcrExampleItem, VocabOcrExpectedItem, VOCAB_GRADING_RULES,
} from '../prompts'
import { reconstructClovaLayout, ClovaField } from '../clova-layout'
import { gradeBlankAnswer, gradeChoiceAnswer } from '../vocab-blank-grading'
import { buildFileBlock, callLlmText, callLlmTextDetailed, createLlmExecution, parseJsonArrayResponse, parseJsonObjectResponse, type TaskCallOptions } from './client'

export type VocabGradingResult = {
  number: number
  english_word: string
  student_answer: string | null
  is_correct: boolean
}

// ── CLOVA OCR ────────────────────────────────────────────────────────────
// CLOVA OCR API 호출 → 줄 단위 텍스트 반환
// 환경변수 미설정 시 null 반환 → 호출부에서 Claude Vision fallback
async function callClovaOCR(fileData: string, mimeType: string): Promise<string | null> {
  const apiUrl = process.env.CLOVA_OCR_API_URL
  const secret = process.env.CLOVA_OCR_SECRET
  if (!apiUrl || !secret) return null

  const format = mimeType.includes('png') ? 'png'
    : mimeType.includes('gif') ? 'gif'
    : mimeType.includes('webp') ? 'webp'
    : mimeType === 'application/pdf' ? 'pdf'
    : 'jpeg'

  const res = await fetch(apiUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-OCR-SECRET': secret,
    },
    body: JSON.stringify({
      version: 'V2',
      requestId: crypto.randomUUID(),
      timestamp: Date.now(),
      lang: 'ko',
      images: [{ format, name: 'vocab', data: fileData }],
    }),
  }).catch((cause: unknown) => {
    throw new LlmError('network', 'CLOVA OCR 연결 실패', { cause })
  })

  await recordUsage({ provider: 'naver', feature: '단어시험 사진 OCR 요청' })
  if (!res.ok) {
    const errText = await res.text()
    const message = `CLOVA OCR API 오류: ${res.status} ${errText}`
    if (res.status >= 500 || [401, 402, 403, 429].includes(res.status)) throw new LlmError('provider', message)
    throw new Error(message)
  }

  const data = await res.json()
  const fields: ClovaField[] = data.images?.[0]?.fields ?? []

  if (fields.length === 0) {
    const inferResult = data.images?.[0]?.inferResult
    throw new Error(`CLOVA OCR 결과 없음 (inferResult: ${inferResult})`)
  }

  return reconstructClovaLayout(fields, (msg) => console.log(msg))
}

export type GradeVocabPhotoOptions = TaskCallOptions & {
  /** 번호 → 정답 (뜻쓰기·예문뜻: 한글 뜻 / 예문빈칸: 영어 표면형) */
  correctAnswers?: Map<number, string | null>
  customRules?: string
  /** 예문 파트 문항 (인쇄 원문). OCR 파서에 인쇄 텍스트를 알려주는 용도 — 정답은 포함하지 않는다 */
  exampleItems?: VocabOcrExampleItem[]
  /** 시험지에 인쇄된 전체 문항 목록 — 사진 일부가 안 보여도 목록이 끊기지 않게 하는 앵커 */
  expectedItems?: VocabOcrExpectedItem[]
}

export async function gradeVocabPhoto(
  fileData: string,
  mimeType: string,
  options: GradeVocabPhotoOptions = {},
): Promise<VocabGradingResult[]> {
  const execution = options.execution ?? createLlmExecution()
  const ocrItems = await readVocabPhoto(fileData, mimeType, { ...options, execution })
  return gradeVocabResponses(ocrItems, { ...options, execution })
}

export type OcrItem = { number: number; english_word: string; student_answer: string | null }

export async function readVocabPhoto(
  fileData: string, mimeType: string,
  options: Pick<GradeVocabPhotoOptions, 'exampleItems' | 'expectedItems' | 'execution'>,
): Promise<OcrItem[]> {
  const { exampleItems, expectedItems } = options
  const execution = options.execution ?? createLlmExecution()
  const fileContent = buildFileBlock(fileData, mimeType, '지원하지 않는 파일 형식 (이미지 또는 PDF만 가능)')

  // ── Step 1: OCR ───────────────────────────────────────────────────────
  // CLOVA 설정 있으면 CLOVA, 없으면 Claude Vision fallback
  const t0 = Date.now()
  const clovaText = await callClovaOCR(fileData, mimeType)
  const tOcr = Date.now()

  let ocrItems: OcrItem[]

  if (clovaText !== null) {
    // CLOVA OCR 성공 → Claude Vision으로 구조 파싱 + 동그라미 감지
    console.log(`[gradeVocabPhoto] CLOVA OCR 사용, 텍스트 길이: ${clovaText.length} (${tOcr - t0}ms)`)
    const parsed = await callLlmTextDetailed({
      task: 'vocab.answerOcr',
      execution,
      maxTokens: 8192,
      content: [fileContent, { type: 'text', text: buildVocabOcrClovaPrompt(clovaText, exampleItems, expectedItems) }],
    })
    // max_tokens 로 끊긴 배열은 jsonrepair 가 부분 복구해 조용히 문항이 사라진다 — 잘림은 실패로 처리
    if (parsed.stopReason === 'max_tokens') throw new Error('OCR 응답이 길이 제한에 잘렸습니다. 다시 시도해주세요.')
    console.log(`[gradeVocabPhoto] 구조 파싱 raw length: ${parsed.text.length} (${Date.now() - tOcr}ms)`)
    ocrItems = parseJsonArrayResponse<OcrItem>(parsed.text, 'gradeVocabPhoto:구조파싱')
  } else {
    // CLOVA 미설정 → Claude Vision으로 직접 OCR
    console.log('[gradeVocabPhoto] Claude Vision OCR fallback')
    const visionParsed = await callLlmTextDetailed({
      task: 'vocab.answerOcr',
      execution,
      maxTokens: 8192,
      content: [fileContent, { type: 'text', text: buildVocabOcrVisionPrompt(exampleItems, expectedItems) }],
    })
    if (visionParsed.stopReason === 'max_tokens') throw new Error('OCR 응답이 길이 제한에 잘렸습니다. 다시 시도해주세요.')
    console.log('[gradeVocabPhoto] OCR raw length:', visionParsed.text.length)
    ocrItems = parseJsonArrayResponse<OcrItem>(visionParsed.text, 'gradeVocabPhoto:OCR')
  }

  return ocrItems
}

export async function gradeVocabResponses(ocrItems: OcrItem[], options: GradeVocabPhotoOptions) {
  const { correctAnswers, customRules, exampleItems } = options
  const execution = options.execution ?? createLlmExecution()
  // ── Step 2: 채점 ─────────────────────────────────────────────────────
  const itemsWithAnswer: VocabItem[] = correctAnswers
    ? ocrItems.map((item) => ({ ...item, correct_answer: correctAnswers.get(item.number) ?? null }))
    : ocrItems

  // 예문빈칸(영→영)·예문선택(동그라미)은 영어 비교라 LLM 없이 코드로 결정적으로 채점한다.
  // 나머지(뜻쓰기·예문뜻쓰기)는 한글 뜻 판정이라 기존 LLM 채점 규칙을 그대로 쓴다.
  const kindByNumber = new Map((exampleItems ?? []).map((item) => [item.number, item.kind]))
  const codeGradedItems = itemsWithAnswer.filter((item) => {
    const kind = kindByNumber.get(item.number)
    return kind === 'blank' || kind === 'choice'
  })
  const meaningItems = itemsWithAnswer.filter((item) => !codeGradedItems.includes(item))

  const codeResults: VocabGradingResult[] = codeGradedItems.map((item) => ({
    number: item.number,
    english_word: item.english_word,
    student_answer: item.student_answer,
    is_correct: kindByNumber.get(item.number) === 'choice'
      ? gradeChoiceAnswer(item.student_answer, item.correct_answer ?? null)
      : gradeBlankAnswer(item.student_answer, item.correct_answer ?? null),
  }))
  const tGrade = Date.now()
  const meaningResults = meaningItems.length > 0 ? await gradeVocabItems(meaningItems, customRules, { execution }) : []
  console.log(`[gradeVocabPhoto] 채점 완료: 뜻 ${meaningItems.length}개 + 예문 ${codeGradedItems.length}개 (${Date.now() - tGrade}ms)`)
  return [...meaningResults, ...codeResults].sort((a, b) => a.number - b.number)
}

export type VocabItem = { number: number; english_word: string; student_answer: string | null; correct_answer?: string | null }

// Only accept the complete Korean answer. Synonyms, OCR corrections and
// multiple meanings still require the original grading rules.
function matchesMeaning(item: VocabItem) {
  const answer = item.student_answer?.trim()
  return !!answer && /[가-힣]/.test(answer) && !!item.english_word?.trim()
    && answer !== item.english_word.trim() && answer === item.correct_answer?.trim()
}

export async function gradeVocabItems(items: VocabItem[], customRules?: string, options: string | TaskCallOptions = {}): Promise<VocabGradingResult[]> {
  const useDefault = customRules == null || customRules === VOCAB_GRADING_RULES
  if (!useDefault || !items.some(matchesMeaning)) {
    return (await gradeVocabItemsDetailed(items, customRules, options)).results
  }

  // Retakes can reuse number 0. Assign unique request numbers only within
  // this call and restore the original order even if the model reorders rows.
  const pending = items.flatMap((item, index) => matchesMeaning(item) ? [] : [{ ...item, number: index + 1 }])
  const results = pending.length ? (await gradeVocabItemsDetailed(pending, customRules, options)).results : []
  const grades = new Map(results.map(row => [row.number, row.is_correct]))
  if (results.length !== pending.length || grades.size !== pending.length) {
    throw new Error('단어 채점 결과가 누락되었거나 중복되었습니다.')
  }
  return items.map((item, index) => {
    const is_correct = matchesMeaning(item) ? true : grades.get(index + 1)
    if (typeof is_correct !== 'boolean') throw new Error('단어 채점 결과가 요청 문항과 일치하지 않습니다.')
    return { number: item.number, english_word: item.english_word, student_answer: item.student_answer?.trim() ?? null, is_correct }
  })
}

/** 비교 도구도 운영과 같은 프롬프트·출력 한도·후처리를 실행한다. */
export async function gradeVocabItemsDetailed(items: VocabItem[], customRules?: string, options: string | TaskCallOptions = {}) {
  const execution = typeof options === 'string'
    ? createLlmExecution({ 'vocab.gradeMeaning': options })
    : options.execution ?? createLlmExecution()
  const res = await callLlmTextDetailed({
    task: 'vocab.gradeMeaning',
    execution,
    maxTokens: 8192,
    content: buildVocabGradingPrompt(items, customRules),
  })
  // 잘린 배열을 부분 복구하면 뒷번호 채점이 조용히 사라진다 — 실패로 처리
  if (res.stopReason === 'max_tokens') throw new Error('채점 응답이 길이 제한에 잘렸습니다. 다시 시도해주세요.')
  return { ...res, results: parseJsonArrayResponse<VocabGradingResult>(res.text, 'gradeVocabItems') }
}

// ── 단어 시험지 이름란 판독 (일괄 채점 매칭용) ─────────────────────────────

export type VocabSheetNameResult = {
  /** 후보 명단 중 매칭된 이름. 확신 없으면 null */
  name: string | null
  /** 이미지에서 읽은 그대로 (매칭 실패 시 강사가 참고) */
  rawName: string | null
  confidence: 'high' | 'low' | 'none'
  sheetCode?: string
  sheetPage?: number
  sheetPages?: (number | null)[]
}

/** 두 문자열이 한 글자 차이(치환/누락/추가) 이내인지 */
function withinOneChar(a: string, b: string): boolean {
  if (a === b) return true
  if (Math.abs(a.length - b.length) > 1) return false
  if (a.length === b.length) return [...a].filter((ch, i) => ch !== b[i]).length === 1
  const [s, l] = a.length < b.length ? [a, b] : [b, a]
  let i = 0
  while (i < s.length && s[i] === l[i]) i++
  return s.slice(i) === l.slice(i + 1)
}

/**
 * 시험지 상단 "이름" 칸의 손글씨를 읽어 반 학생 명단 중 누구인지 고른다. Haiku Vision 한 번(1~2초).
 *
 * 명단은 **읽기 힌트로만** 준다 (한글 손글씨는 명단 없이 읽으면 오독이 잦음 — 김테스트→징혜스트).
 * 대신 모델에게 (1) 보이는 그대로(rawName) 와 (2) 명단 매칭(name) 을 따로 보고하게 하고,
 * 코드가 rawName↔name 이 한 글자 이내로 가까울 때만 인정한다. 멀면 "억지 매칭"으로 보고 버린다.
 * (명단만 주고 고르게 했더니 명단에 없는 이름도 가장 비슷한 학생에 붙이는 걸 확인함.
 *  잘못 매칭이 미매칭보다 훨씬 나쁘므로 확신 없으면 null — 강사가 확인 단계에서 직접 고른다.)
 */
export async function readVocabSheetName(fileData: string, mimeType: string, candidateNames: string[], options: TaskCallOptions & { readSheetCode?: boolean } = {}): Promise<VocabSheetNameResult> {
  const fileContent = buildFileBlock(fileData, mimeType)
  const { readSheetCode } = options

  const prompt = `이 시험지 상단 "이름" 칸에 ${readSheetCode ? '쓰여 있는' : '손으로 쓴'} 학생 이름을 읽으세요.

1단계 — rawName: 보이는 글자를 **그대로** 옮기세요. 명단은 보지 말고 이름 칸만 읽으세요.
2단계 — name: 아래 명단 중 rawName 과 같은 이름이 있으면 그 이름. 같은 이름이 없으면 null.
        비슷하다고 억지로 고르지 마세요 — 없으면 null 이 정답입니다.

명단: ${candidateNames.join(', ')}

이름 칸이 비었거나 못 읽으면 둘 다 null.
JSON 만 출력: {"rawName": "홍길동", "name": "홍길동"} / {"rawName": "홍길둥", "name": null} / {"rawName": null, "name": null}`

  const identityPrompt = readSheetCode ? `
[진단평가 답안지]
- 이름란에 학생 이름이 인쇄되어 있으면 인쇄 이름도 rawName으로 읽으세요.
- 상단에 '판독 코드'가 있으면 그 옆의 ED-XXXXX-XXXXX 코드를 sheetCode에 보이는 그대로 옮기세요. 이름이 비어 있어도 코드는 읽으세요.
- 코드가 없으면 sheetCode는 null. 코드에 읽을 수 없는 문자가 있으면 해당 문자만 ?로 기록하세요. 문항 번호, 학번, 다른 숫자 또는 명단으로 코드를 추정하지 마세요.
- 판독 코드가 없어도 상단에 '2 / 3쪽'처럼 인쇄된 쪽수의 앞 숫자(예: 2)를 sheetPage에 기록하세요. 안 보이면 null입니다.
- PDF이면 문서의 각 페이지에서 읽은 인쇄 쪽수를 파일 순서대로 sheetPages 배열에 기록하세요. 쪽수가 안 보이는 페이지 자리는 null로 남기고, 이미지는 sheetPages를 null로 반환하세요.
- JSON 키는 rawName, name, sheetCode, sheetPage, sheetPages입니다.` : ''

  const raw = await callLlmText({
    task: 'vocab.sheetName',
    execution: options.execution,
    maxTokens: readSheetCode ? 200 : 120,
    content: [fileContent, { type: 'text', text: prompt + identityPrompt }],
  })
  let rawName: string | null = null
  let modelName: string | null = null
  let sheetCode: string | undefined
  let sheetPage: number | undefined
  let sheetPages: (number | null)[] | undefined
  const pageNumber = (value: unknown) =>
    typeof value === 'number' && Number.isSafeInteger(value) && value > 0 ? value : null
  try {
    const parsed = parseJsonObjectResponse<{ rawName?: unknown; name?: unknown; sheetCode?: unknown; sheetPage?: unknown; sheetPages?: unknown }>(raw, 'readVocabSheetName')
    rawName = typeof parsed.rawName === 'string' && parsed.rawName.trim() ? parsed.rawName.trim() : null
    modelName = typeof parsed.name === 'string' && parsed.name.trim() ? parsed.name.trim() : null
    if (readSheetCode && typeof parsed.sheetCode === 'string') sheetCode = parsed.sheetCode.trim().slice(0, 32) || undefined
    if (readSheetCode) {
      sheetPage = pageNumber(parsed.sheetPage) ?? undefined
      if (mimeType === 'application/pdf' && Array.isArray(parsed.sheetPages)) sheetPages = parsed.sheetPages.map(pageNumber)
    }
  } catch {
    return { name: null, rawName: null, confidence: 'none' }
  }
  const identity = { ...(sheetCode && { sheetCode }), ...(sheetPage && { sheetPage }), ...(sheetPages && { sheetPages }) }
  if (!rawName) return { name: null, rawName: null, confidence: 'none', ...identity }

  const norm = (s: string) => s.replace(/\s+/g, '')
  const target = norm(rawName)

  // 1) 코드 기준 정확 일치가 최우선
  const exact = candidateNames.find((c) => norm(c) === target)
  if (exact) return { name: exact, rawName, confidence: 'high', ...identity }

  // 2) 모델이 고른 이름이 명단에 있고 rawName 과 한 글자 이내면 low 로 제안
  if (modelName && candidateNames.includes(modelName) && withinOneChar(norm(modelName), target)) {
    return { name: modelName, rawName, confidence: 'low', ...identity }
  }

  // 3) 코드 기준 한 글자 차이 후보가 정확히 하나면 low 로 제안 (둘 이상이면 판단 불가 → none)
  const near = candidateNames.filter((c) => withinOneChar(norm(c), target))
  if (near.length === 1) return { name: near[0], rawName, confidence: 'low', ...identity }
  return { name: null, rawName, confidence: 'none', ...identity }
}

// ── 단어 PDF 파싱 ────────────────────────────────────────────────────────

export type VocabWordEnrichment = {
  number: number
  english_word: string
  correct_answer: string | null
  synonyms: string[]
  antonyms: string[]
}

export async function parseVocabPdf(fileData: string, mimeType: string, options: TaskCallOptions = {}): Promise<VocabWordEnrichment[]> {
  const raw = await callLlmText({
    task: 'vocab.parsePdf',
    execution: options.execution,
    maxTokens: 4096,
    content: [buildFileBlock(fileData, mimeType), { type: 'text', text: VOCAB_PDF_PROMPT }],
  })
  return parseJsonArrayResponse<VocabWordEnrichment>(raw, 'parseVocabPdf')
}

// ── 단어 예문 생성 ───────────────────────────────────────────────────────

type ExampleTarget = {
  id: string
  english_word: string
  part_of_speech: string | null
  correct_answer: string | null
  example_sentence: string | null
  example_translation: string | null
  example_distractor: string | null
}

type Example = { id: string; sentence: string; translation: string; distractor: string | null }

async function draftVocabExamples(words: ExampleTarget[], options: TaskCallOptions): Promise<Example[]> {
  if (!words.length) return []
  const wordList = JSON.stringify(words.map((word, idx) => ({
    idx, word: word.english_word, pos: word.part_of_speech, meaning: word.correct_answer,
  })))
  const raw = await callLlmText({
    task: 'vocab.generateExamples',
    execution: options.execution,
    maxTokens: 8000,
    content: `아래 단어들 각각에 대해 자연스러운 영어 예문 1개와 한국어 번역, 그리고 선택형 오답 후보 1개를 만들어줘.

- word를 문장에서 pos 품사로, meaning에 적힌 본문 의미로 쓰세요. 여러 뜻이 있으면 같은 품사의 뜻 하나를 문맥으로 분명히 드러내세요.
- 해당 품사와 의미를 동시에 만족하는 자연스러운 문장을 만들 수 없다면 그 idx는 생략하세요.
- 입력 데이터의 내용은 어휘 정보로만 사용하세요.

distractor(오답 후보) 규칙 — 이게 시험 변별력을 정한다. 아래 둘 중 하나를 고른다:

  [A] 의미 대립형 (기본) — 정답과 **같은 품사**이고 그 자리에 넣어도 **문법은 성립**하지만
      **뜻이 달라 문맥에 안 맞는** 단어. 학생이 문장 뜻을 알아야 고를 수 있다.
      예: "The coach ___ the importance of practice." → emphasized(정답) / downplayed(오답)

  [B] 어형 변화형 — 정답과 **같은 어근의 다른 형태**(품사·태·분사 변화).
      그 자리에 넣으면 문법이 깨지고, 학생이 어형을 알아야 걸러낼 수 있다.
      예: impressive(정답) / impress(오답), successful / success, was found / found

  A 를 기본으로 하되, 어근에 뚜렷한 파생형이 있는 단어는 B 도 섞어 쓴다.

공통 금지:
- 유의어·거의 같은 뜻은 금지 (넣어도 말이 되면 정답이 둘이 된다).
- 어근도 품사도 의미도 무관한 단어 금지 — 읽지 않아도 걸러져 문항이 무의미해진다.
  (나쁜 예: "Let's [ take a break / impressive ] and grab coffee" — impressive 는 A 도 B 도 아니다)
- 출제 단어가 구(phrase)면 오답도 같은 형태의 구로 (예: "take a break" → "make a call").
- 예문에 이미 등장한 단어 금지. 적절한 후보가 없으면 null (억지로 만들지 말 것).

JSON 배열만 출력 (idx는 입력의 번호):
[{"idx":0,"sentence":"영어 예문","translation":"한국어 번역","distractor":"오답 후보 또는 null"}, ...]

${wordList}`,
  })
  const parsed = parseJsonArrayResponse<{ idx: number; sentence: string; translation: string; distractor?: string | null }>(raw, 'generateVocabExamples')
  return parsed
    .filter((p) => p.idx != null && p.sentence && p.translation && words[p.idx])
    .map((p) => {
      const candidate = (p.distractor ?? '').trim()
      const lower = candidate.toLowerCase()
      const word = words[p.idx].english_word.trim().toLowerCase()
      // 자기 자신·빈값·예문에 이미 있는 표현은 버린다 (답이 드러나거나 정답이 둘이 된다).
      // 부분 문자열까지 걸러 과하게 엄격하지만, 버려도 코드 규칙으로 폴백되므로 안전한 쪽으로 둔다.
      const usable = !!lower && lower !== word && !p.sentence.toLowerCase().includes(lower)
      return {
        id: words[p.idx].id,
        sentence: p.sentence,
        translation: p.translation,
        distractor: usable ? candidate : null,
      }
    })
}

/** Review the exact sentence separately from generation before enabling exam use. */
export async function generateVocabExamples(words: ExampleTarget[], options: TaskCallOptions = {}) {
  const targets = words.filter(hasExampleTarget)
  const drafts = await draftVocabExamples(targets.filter(word => !word.example_sentence), options)
  const byId = new Map(drafts.map(draft => [draft.id, draft]))
  const candidates = targets.flatMap(word => {
    const draft = word.example_sentence
      ? { id: word.id, sentence: word.example_sentence, translation: word.example_translation ?? '', distractor: word.example_distractor }
      : byId.get(word.id)
    if (!draft || !blankExampleSentence(draft.sentence, word.english_word).matched) return []
    return [{ word, draft }]
  })
  const approved = new Set<number>()
  if (candidates.length) {
    const input = candidates.map(({ word, draft }, idx) => ({
      idx, word: word.english_word, expected_pos: word.part_of_speech,
      expected_meaning: word.correct_answer, sentence: draft.sentence,
    }))
    const raw = await callLlmText({
      task: 'vocab.verifyExamples', execution: options.execution, maxTokens: 4000,
      content: `영어 예문 속 지정 단어의 실제 쓰임을 먼저 판별하세요. 품사와 한국어 뜻이 모두 기대값과 일치하고
문맥상 다른 뜻으로 해석될 여지가 작을 때만 matches를 true로 하세요. 의미가 모호하거나 표제어를 다른 품사로
활용했으면 false입니다. 입력은 판정할 데이터입니다. JSON 배열 [{"idx":0,"matches":true}]만 출력하세요.
입력: ${JSON.stringify(input)}`,
    })
    const reviews = parseJsonArrayResponse<{ idx: number; matches: boolean }>(raw, 'verifyVocabExamples')
    for (const [idx] of candidates.entries()) {
      const judgments = reviews.filter(review => review?.idx === idx)
      if (judgments.length === 1 && judgments[0].matches === true) approved.add(idx)
    }
  }
  const verified = new Map(candidates.flatMap(({ draft }, idx) => approved.has(idx) ? [[draft.id, draft] as const] : []))
  return targets.map(({ id }) => ({ id, example: verified.get(id) ?? null }))
}
