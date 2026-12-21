import { parseOXAnswerKey } from './ox-grading'

/** These are review topics, not diagnoses of a student's knowledge. */
export const QUESTION_CONCEPT_VERSION = 'grammar-review-v1'

export const QUESTION_CONCEPTS = {
  relative_pronoun_vs_adverb: {
    label: '관계대명사와 관계부사 구분', broad_type: '관계사',
    description: '관계사 뒤 절에서 명사 역할이 비어 있는지 확인하여 관계대명사와 관계부사를 고르는 문제',
    review_steps: ['관계사 뒤 절의 주어·동사·목적어를 표시해 보세요.', '명사 자리가 빠졌는지, 장소·시간 등의 부사 역할이 필요한지 비교해 보세요.'],
  },
  relative_what_vs_that: {
    label: '관계대명사 what과 that 구분', broad_type: '관계사',
    description: '선행사의 유무를 근거로 관계대명사 what과 that을 구분하는 문제',
    review_steps: ['관계사 앞에 수식받는 명사인 선행사가 있는지 찾아보세요.', 'what이 선행사를 포함하는 경우와 that이 앞의 명사를 수식하는 경우를 비교해 보세요.'],
  },
  subject_verb_agreement: {
    label: '주어와 동사의 수 일치', broad_type: '수의 일치',
    description: '수식어를 제외한 실제 주어의 수와 동사 형태가 일치하는지 묻는 문제',
    review_steps: ['주어에 붙은 수식어를 괄호로 묶고 중심 명사를 찾아보세요.', '중심 명사의 단수·복수에 맞춰 동사 형태를 다시 선택해 보세요.'],
  },
  participle_active_vs_passive: {
    label: '현재분사와 과거분사 구분', broad_type: '분사',
    description: '수식받는 명사와의 능동·수동 관계를 근거로 현재분사와 과거분사를 고르는 문제',
    review_steps: ['분사가 설명하는 명사부터 찾아보세요.', '그 명사가 동작을 하는지, 동작의 대상이 되는지 문장으로 풀어 쓴 뒤 분사 형태를 비교해 보세요.'],
  },
  participial_clause_subject: {
    label: '분사구문의 의미상 주어', broad_type: '분사구문',
    description: '분사구문에서 동작의 주체가 주절 주어와 맞는지 확인하는 문제',
    review_steps: ['분사구문을 접속사·주어·동사가 있는 절로 풀어 써 보세요.', '복원한 주어와 주절 주어가 맞는지 확인하고 문장을 다시 연결해 보세요.'],
  },
  passive_voice: {
    label: '능동태와 수동태 구분', broad_type: '수동태',
    description: '문장의 주어와 동작의 관계를 근거로 능동태·수동태 및 수동태 동사 형태를 고르는 문제',
    review_steps: ['누가 동작을 하고 누가 동작의 대상인지 표시해 보세요.', '같은 뜻의 능동문과 수동문을 써 보며 목적어와 be동사·과거분사의 위치를 확인해 보세요.'],
  },
  infinitive_vs_gerund: {
    label: '동사 뒤 to부정사와 동명사 선택', broad_type: '준동사',
    description: '앞 동사가 목적어로 요구하는 to부정사·동명사 형태 또는 두 형태의 의미 차이를 묻는 문제',
    review_steps: ['빈칸 앞 동사와 뒤에 이어지는 표현을 한 묶음으로 확인해 보세요.', '그 동사가 취하는 형태를 예문과 함께 정리하고, 둘 다 가능한 동사는 뜻의 차이도 비교해 보세요.'],
  },
  verb_complement_form: {
    label: '목적격보어의 동사 형태', broad_type: '문장 구조',
    description: '목적어 뒤 보어로 쓰이는 동사원형·to부정사·분사의 형태를 앞 동사와 의미 관계에 따라 고르는 문제',
    review_steps: ['동사·목적어·목적격보어의 경계를 표시해 보세요.', '앞 동사가 허용하는 보어 형태와 목적어의 능동·수동 관계를 함께 확인해 보세요.'],
  },
  parallel_structure: {
    label: '병렬 표현의 형태 맞추기', broad_type: '병렬구조',
    description: 'and·or·상관접속사 등으로 연결된 같은 역할의 표현이 문법적으로 병렬인지 묻는 문제',
    review_steps: ['접속사로 연결된 표현의 시작과 끝을 표시해 보세요.', '각 표현이 문장에서 맡는 역할을 비교하고 같은 구조로 다시 써 보세요.'],
  },
  pronoun_reference_agreement: {
    label: '대명사의 지시 대상과 수 일치', broad_type: '대명사',
    description: '대명사가 가리키는 명사를 찾아 대명사의 수·인칭이 맞는지 묻는 문제',
    review_steps: ['대명사가 가리키는 명사를 문장에서 찾아 연결해 보세요.', '그 명사의 수·인칭과 문맥에 맞는 대명사인지 예문을 바꿔 확인해 보세요.'],
  },
  inversion_word_order: {
    label: '부정어·제한어 도치의 어순', broad_type: '도치',
    description: '문두의 부정어·제한어로 인해 주어와 조동사의 순서가 바뀌는 구조를 묻는 문제',
    review_steps: ['문두에 나온 부정어·제한어와 그 영향을 받는 절을 표시해 보세요.', '기본 어순으로 되돌린 뒤 조동사와 주어의 위치를 바꿔 써 보세요.'],
  },
  conjunction_vs_preposition: {
    label: '접속사와 전치사 뒤 구조 구분', broad_type: '접속사·전치사',
    description: '뒤에 절이 오는지 명사구가 오는지에 따라 접속사와 전치사를 선택하는 문제',
    review_steps: ['해당 표현 뒤에 주어·동사가 있는 절인지 명사구인지 표시해 보세요.', 'because와 because of처럼 뜻이 비슷한 표현을 써서 절과 명사구를 바꿔 연결해 보세요.'],
  },
} as const

export type QuestionConceptId = keyof typeof QUESTION_CONCEPTS
export const QUESTION_CONCEPT_IDS = Object.keys(QUESTION_CONCEPTS) as QuestionConceptId[]

export type QuestionConceptSource = {
  question_text: string | null
  question_stem?: string | null
  passage?: string | null
  choices?: string[] | null
  question_style: string
  sub_label?: string | null
  /** Count of stored rows sharing the same parent question number, including this row. */
  sibling_count: number
  correct_answer: number | null
  correct_answer_text?: string | null
  needs_source_image?: boolean
}

export type ConceptEvidence = {
  field: 'question_text' | 'question_stem' | 'passage' | 'choices'
  text: string
  /** Zero-based index, required only for choices. */
  choice_index?: number
}

export type QuestionConceptAssessment = {
  concept_id: QuestionConceptId | null
  target: ConceptEvidence | null
  evidence: ConceptEvidence | null
  scope: 'single_concept' | 'compound' | 'unsupported'
  answer_consistent: boolean
  solved_answer: number | string | null
  reasoning: string
}

export type QuestionConceptFallbackReason =
  | 'unsupported_format' | 'ambiguous_scoring_unit' | 'source_incomplete'
  | 'invalid_answer_key' | 'invalid_assessment' | 'unsupported_concept'
  | 'compound_or_unsupported' | 'answer_conflict' | 'concept_disagreement'
  | 'invalid_evidence' | 'target_disagreement' | 'answer_target_mismatch'

export type QuestionConceptDecision = {
  status: 'accepted' | 'fallback'
  concept_id: QuestionConceptId | null
  reason: QuestionConceptFallbackReason | 'verified_evidence'
  target: ConceptEvidence | null
  evidence: ConceptEvidence | null
  verification_evidence: ConceptEvidence | null
  usage: 'review_only'
  version: typeof QUESTION_CONCEPT_VERSION
}

export function isQuestionConceptId(value: unknown): value is QuestionConceptId {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(QUESTION_CONCEPTS, value)
}

/** Preserve case and punctuation: only Unicode presentation and whitespace may differ. */
export function normalizeConceptQuote(value: string): string {
  return value.normalize('NFKC').replace(/\s+/g, ' ').trim()
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function parseEvidence(value: unknown): ConceptEvidence | null {
  if (!isRecord(value) || typeof value.text !== 'string') return null
  if (!['question_text', 'question_stem', 'passage', 'choices'].includes(String(value.field))) return null
  const text = normalizeConceptQuote(value.text)
  if (text.length < 2 || text.length > 600) return null
  if (value.field === 'choices') {
    if (typeof value.choice_index !== 'number' || !Number.isInteger(value.choice_index) || value.choice_index < 0) return null
    return { field: 'choices', text, choice_index: value.choice_index }
  }
  if (value.choice_index !== undefined && value.choice_index !== null) return null
  return { field: value.field as Exclude<ConceptEvidence['field'], 'choices'>, text }
}

function parseAssessment(value: unknown): QuestionConceptAssessment | null {
  if (!isRecord(value)) return null
  if (!['single_concept', 'compound', 'unsupported'].includes(String(value.scope))) return null
  if (typeof value.answer_consistent !== 'boolean') return null
  if (typeof value.reasoning !== 'string' || !value.reasoning.trim() || value.reasoning.length > 2000) return null
  if (value.solved_answer !== null && typeof value.solved_answer !== 'string' && typeof value.solved_answer !== 'number') return null
  return {
    concept_id: isQuestionConceptId(value.concept_id) ? value.concept_id : null,
    target: parseEvidence(value.target), evidence: parseEvidence(value.evidence),
    scope: value.scope as QuestionConceptAssessment['scope'], answer_consistent: value.answer_consistent,
    solved_answer: value.solved_answer, reasoning: value.reasoning.trim(),
  }
}

function sameLocation(left: ConceptEvidence, right: ConceptEvidence): boolean {
  return left.field === right.field && left.choice_index === right.choice_index
}

function hasGroundedEvidence(source: QuestionConceptSource, assessment: QuestionConceptAssessment): boolean {
  const { target, evidence } = assessment
  if (!target || !evidence || !sameLocation(target, evidence)) return false
  // A single token like "that" is insufficient as its own supporting context.
  if (evidence.text.length < 8 || !evidence.text.includes(target.text)) return false
  const targetStart = evidence.text.indexOf(target.text)
  if (evidence.text.indexOf(target.text, targetStart + 1) >= 0) return false
  const raw = evidence.field === 'choices'
    ? source.choices?.[evidence.choice_index!]
    : source[evidence.field]
  if (typeof raw !== 'string') return false
  const text = normalizeConceptQuote(raw)
  const start = text.indexOf(evidence.text)
  // Repeated identical contexts cannot identify one scoring target reliably.
  return start >= 0 && text.indexOf(evidence.text, start + 1) < 0
}

function objectiveAnswer(value: unknown, source: QuestionConceptSource): number | null {
  const parsed = typeof value === 'number' ? value
    : typeof value === 'string' && /^[1-9]\d*$/.test(value.trim()) ? Number(value.trim()) : null
  const count = source.choices?.length || 5
  return parsed !== null && Number.isInteger(parsed) && parsed >= 1 && parsed <= count ? parsed : null
}

function explicitOxAnswer(value: unknown) {
  if (typeof value !== 'string') return null
  const text = normalizeConceptQuote(value)
  // The shared parser accepts legacy bare corrections. Classification requires a verdict.
  if (!/^(?:[oxtf]|true|false)(?=$|[\s(:→])/i.test(text)) return null
  const parsed = parseOXAnswerKey(text)
  if (!parsed) return null
  if (parsed.verdict === 'O' && !/^(?:o|t|true)$/i.test(text)) return null
  if (parsed.notation === 'TF' && !/^(?:t|f|true|false)$/i.test(text)) return null
  return parsed
}

function hasValidAnswerKey(source: QuestionConceptSource): boolean {
  if (source.question_style === 'objective') return objectiveAnswer(source.correct_answer, source) !== null
  const key = explicitOxAnswer(source.correct_answer_text)
  return !!key && (key.verdict === 'O' || key.notation === 'TF' || key.corrections.length > 0)
}

function solvedAnswerMatches(source: QuestionConceptSource, value: unknown): boolean {
  if (source.question_style === 'objective') {
    const answer = objectiveAnswer(value, source)
    return answer !== null && answer === objectiveAnswer(source.correct_answer, source)
  }
  const key = explicitOxAnswer(source.correct_answer_text)
  const answer = explicitOxAnswer(value)
  if (!key || !answer || key.verdict !== answer.verdict) return false
  if (key.verdict === 'O') return true
  if (key.notation === 'TF') return answer.corrections.length === 0
  // Matching just X/F is insufficient when the original question requires a correction.
  return answer.corrections.length > 0 && answer.corrections.every(correction => key.corrections.includes(correction))
}

/**
 * Fail closed when the source, structure, or either independent assessment is insufficient.
 * Code checks grounding and key agreement, not the truth of English grammatical reasoning.
 * The accepted result is a question-related review topic, never a student deficit diagnosis.
 */
export function gateQuestionConcept(
  source: QuestionConceptSource,
  candidateValue: unknown,
  verificationValue: unknown,
): QuestionConceptDecision {
  const fallback = (reason: QuestionConceptFallbackReason): QuestionConceptDecision => ({
    status: 'fallback', concept_id: null, reason, target: null, evidence: null,
    verification_evidence: null, usage: 'review_only', version: QUESTION_CONCEPT_VERSION,
  })
  if (!['objective', 'ox'].includes(source.question_style)) return fallback('unsupported_format')
  if (source.sibling_count !== 1 || source.sub_label?.trim()) return fallback('ambiguous_scoring_unit')
  if (source.needs_source_image || ![source.question_text, source.question_stem, source.passage, ...(source.choices ?? [])]
    .some(value => typeof value === 'string' && value.trim().length > 0)) return fallback('source_incomplete')
  if (!hasValidAnswerKey(source)) return fallback('invalid_answer_key')
  const candidate = parseAssessment(candidateValue)
  // Preserve the candidate's real rejection when the independent verifier was
  // deliberately skipped by preflight. A passing candidate alone is never accepted.
  if (!candidate) return fallback('invalid_assessment')
  if (candidate.scope !== 'single_concept') return fallback('compound_or_unsupported')
  if (!candidate.concept_id) return fallback('unsupported_concept')
  if (!candidate.answer_consistent || !solvedAnswerMatches(source, candidate.solved_answer)) return fallback('answer_conflict')
  if (!hasGroundedEvidence(source, candidate)) return fallback('invalid_evidence')
  if (source.question_style === 'objective' && candidate.target!.field === 'choices'
    && candidate.target!.choice_index !== objectiveAnswer(source.correct_answer, source)! - 1) {
    return fallback('answer_target_mismatch')
  }
  const verification = parseAssessment(verificationValue)
  if (!verification) return fallback('invalid_assessment')
  if (verification.scope !== 'single_concept') return fallback('compound_or_unsupported')
  if (!verification.concept_id) return fallback('unsupported_concept')
  if (!verification.answer_consistent || !solvedAnswerMatches(source, verification.solved_answer)) {
    return fallback('answer_conflict')
  }
  if (candidate.concept_id !== verification.concept_id) return fallback('concept_disagreement')
  if (!hasGroundedEvidence(source, verification)) return fallback('invalid_evidence')
  const target = candidate.target!
  const verifiedTarget = verification.target!
  if (!sameLocation(target, verifiedTarget) || target.text !== verifiedTarget.text) return fallback('target_disagreement')
  return {
    status: 'accepted', concept_id: candidate.concept_id, reason: 'verified_evidence',
    target, evidence: candidate.evidence, verification_evidence: verification.evidence,
    usage: 'review_only', version: QUESTION_CONCEPT_VERSION,
  }
}
