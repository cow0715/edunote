import type { QuestionPresentation } from '@/lib/question-presentation'
export type Week = {
  id: string; class_id: string; week_number: number; start_date: string | null
  vocab_total: number; reading_total: number; homework_total: number
  display_label?: string
  period_label?: string | null
  period_week_number?: number | null
  class_period_id?: string | null
}
export type WeekScore = {
  id: string; week_id: string
  reading_correct: number | null; vocab_correct: number | null; homework_done: number | null; memo: string | null
  vocab_retake_correct: number | null
}
export type ConceptTag = { id: string; name: string; category_id: string | null; category_name: string | null }
/** Only server-validated concepts are included in a shared report. */
export type ConceptReview = { concept_id: string; label: string; review_steps: readonly string[] }
export type StudentAnswer = {
  id: string; week_score_id: string; is_correct: boolean
  student_answer: number | null; student_answer_text: string | null; ai_feedback: string | null
  needs_review?: boolean | null
  /** ox(T/F) 문항의 학생 선택 — 이 유형은 답이 student_answer_text 가 아니라 여기 들어온다 */
  ox_selection?: string | null
  exam_question: QuestionPresentation & {
    id: string; week_id: string; question_number: number; sub_label: string | null
    exam_type: 'reading' | 'vocab' | null; question_style: string
    correct_answer: number | null; correct_answer_text: string | null
    explanation?: string | null; question_text?: string | null
    question_stem?: string | null; passage?: string | null; choices?: string[] | null
    needs_source_image?: boolean | null; source_image_reason?: string | null
    source_page?: number | null; source_image_path?: string | null
    concept_review?: ConceptReview | null
    exam_question_tag: { concept_tag: ConceptTag | null }[]
  } | null
}
export type AttendanceRecord = { scanned_at?:string|null; id: string; class_id: string; date: string; status: 'present' | 'late' | 'absent' }
export type ClinicAttendanceRecord = {
  id: string
  clinic_slot_id: string
  date: string
  status: 'present' | 'absent'
  clinic_slot?: {
    weekday: string
    starts_at: string
    ends_at: string
  } | null
}
export type VocabWord = {
  id: string; week_id: string; number: number; passage_label: string | null; english_word: string
  part_of_speech: string | null
  correct_answer: string | null; synonyms: string[] | null; antonyms: string[] | null
  derivatives: string | null
  example_sentence: string | null; example_translation: string | null
}
export type VocabAnswer = {
  id: string; week_score_id: string; is_correct: boolean
  test_number: number | null
  test_word: string | null
  test_source: string | null
  /** 예문 유형일 때 시험지에 인쇄된 문장 (예문뜻: 괄호 / 빈칸: ___ / 선택: [ A / B ]) */
  test_prompt?: string | null
  /** 예문빈칸/선택의 정답 영어 (역산). 그 외 null */
  example_answer?: string | null
  /** 예문선택의 두 후보 뜻 [왼쪽, 오른쪽]. 그 외 null */
  choice_meanings?: [string | null, string | null] | null
  student_answer: string | null
  retake_answer: string | null; retake_is_correct: boolean | null
  vocab_word: VocabWord | null
}
export type ShareData = {
  student: { id: string; name: string; school: string | null; grade: string | null }
  classes: { id: string; name: string; academic_year?: number | null; school_name?: string | null; grade_level?: number | null }[]
  currentPeriod: { id: string; class_id: string; label: string; start_date: string; end_date: string | null; is_current: boolean } | null
  periodOptions: { id: string; class_id: string; class_name: string; class_type?: 'regular' | 'special'; label: string; start_date: string; end_date: string | null; is_current: boolean; is_active_class: boolean; week_count?: number }[]
  weeks: Week[]; weekScores: WeekScore[]; studentAnswers: StudentAnswer[]
  vocabAnswers: VocabAnswer[]; vocabWords: VocabWord[]; attendance: AttendanceRecord[]
  clinicAttendance: ClinicAttendanceRecord[]
  classAverages: Record<string, { readingRate: number | null; vocabRate: number | null }>
}

export const CIRCLE_NUM = ['①', '②', '③', '④', '⑤']
export type TabId = 'menu' | 'lessons' | 'attendance' | 'home' | 'score' | 'analysis' | 'vocab' | 'wrongnote'

// ── 차트 입력 타입 ──────────────────────────────────────────────────────────
// 화면과 /dev 차트에서 같은 입력 형태를 사용한다.
// 모델이 차트 컴포넌트를 import 하지 않도록 데이터 타입은 여기 둔다.

export type TrendItem = {
  label: string
  readingRate: number | null
  vocabRate: number | null
  classReadingRate: number | null
  classVocabRate: number | null
}
export type HomeworkItem = { label: string; rate: number; done: number; total: number }
export type RadarItem = { name: string; rate: number; correct: number; total: number }
