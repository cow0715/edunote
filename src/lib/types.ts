export interface Teacher {
  id: string;
  auth_id: string;
  email: string;
  name: string;
  created_at: string;
}

export interface Student {
  id: string;
  teacher_id: string;
  name: string;
  phone: string | null;
  father_phone: string | null;
  mother_phone: string | null;
  school: string | null;
  grade: string | null;
  memo: string | null;
  share_token: string;
  created_at: string;
}

export interface StudentEnrollment {
  class_id: string;
  joined_at: string | null;
  left_at: string | null;
  class: { name: string } | null;
}

export interface StudentWithEnrollments extends Student {
  class_student: StudentEnrollment[];
}

export interface Class {
  id: string;
  teacher_id: string;
  name: string;
  description: string | null;
  start_date: string;
  end_date: string;
  schedule_days: string[];
  academic_year: number | null;
  school_name: string | null;
  grade_level: number | null;
  learning_mode?: 'legacy' | 'csat'
  class_type: 'regular' | 'special';
  archived_at: string | null;
  created_at: string;
}

export interface ClassPeriod {
  id: string;
  class_id: string;
  label: string;
  semester: 1 | 2;
  exam_type: 'midterm' | 'final' | 'other';
  start_date: string;
  end_date: string | null;
  is_current: boolean;
  sort_order: number;
  created_at: string;
  updated_at: string;
}

export interface ClassStudent {
  joined_at?: string | null;
  left_at?: string | null;
  id: string;
  class_id: string;
  student_id: string;
  created_at: string;
  student?: Student;
}

export interface Week {
  vocab_list_public?: boolean
  id: string;
  class_id: string;
  week_number: number;
  start_date: string | null;
  vocab_total: number;
  reading_total: number;
  homework_total: number;
  answer_sheet_path: string | null;
  vocab_source_type?: string | null;
  vocab_source_file_name?: string | null;
  vocab_source_uploaded_at?: string | null;
  vocab_examples_generated_at?: string | null;
  created_at: string;
  display_label?: string;
  period_label?: string | null;
  period_week_number?: number | null;
  class_period_id?: string | null;
}

export interface ConceptCategory {
  exam_scope?: 'csat' | 'legacy';
  id: string;
  teacher_id: string;
  name: string;
  sort_order: number;
  created_at: string;
}

export interface ConceptTag {
  exam_scope?: 'csat' | 'legacy';
  course_code?: string | null;
  id: string;
  teacher_id: string;
  concept_category_id: string | null;
  name: string;
  sort_order: number;
  created_at: string;
  concept_category?: ConceptCategory;
}

export interface ExamQuestion {
  source_section?: 'general' | 'written' | null;
  source_question_number?: number | null;
  display_order?: number | null;
  passage_group?: string | null;
  shared_passage?: string | null;
  id: string;
  week_id: string;
  question_number: number;
  sub_label: string | null;  // 소문항 (예: 'a', 'b'), null = 소문항 없음
  question_type: string | null;
  question_text: string | null;
  question_stem: string | null;
  passage: string | null;
  choices: string[] | null;
  correct_answer: number;
  correct_answer_text: string | null;
  extra_correct_answers: number[];
  grading_criteria: string | null;
  explanation: string | null;
  needs_source_image: boolean;
  source_image_reason: string | null;
  source_page: number | null;
  source_bbox: { x: number; y: number; width: number; height: number } | null;
  source_image_path: string | null;
  exam_type: 'vocab' | 'reading';
  question_style: 'objective' | 'subjective' | 'ox' | 'multi_select' | 'find_error';
  is_void: boolean;
  all_correct: boolean;
  created_at: string;
  exam_question_tag?: { concept_tag: ConceptTag | null }[];
}

export interface WeekScore {
  id: string;
  week_id: string;
  student_id: string;
  vocab_correct: number | null;
  reading_correct: number | null;
  homework_done: number | null;
  memo: string | null;
  created_at: string;
  student?: Student;
}

export interface MockExam {
  id: string;
  teacher_id: string;
  class_id: string | null;
  title: string;
  exam_year: number;
  exam_month: number;
  grade: number | null;
  source: string;
  exam_date: string | null;
  total_score: number;
  grade_cutoffs: Record<string, number>;
  status: 'draft' | 'ready' | 'published';
  created_at: string;
  updated_at: string;
  class?: { id: string; name: string } | null;
  question_count?: number;
  result_count?: number;
}

export interface MockExamQuestion {
  id: string;
  mock_exam_id: string;
  question_number: number;
  correct_answer: string;
  points: number;
  section: 'listening' | 'reading';
  question_type: string;
  difficulty: 'low' | 'medium' | 'high';
  is_void: boolean;
  all_correct: boolean;
  extra_correct_answers: string[];
  created_at: string;
  updated_at: string;
}

export interface MockExamStudentAnswer {
  id: string;
  mock_exam_result_id: string;
  mock_exam_question_id: string;
  student_answer: string | null;
  is_correct: boolean;
  earned_points: number;
  created_at: string;
  updated_at: string;
  mock_exam_question?: Pick<MockExamQuestion, 'question_number'> | null;
}

export interface MockExamReport {
  id: string;
  mock_exam_result_id: string;
  share_token: string;
  snapshot_json: Record<string, unknown>;
  status: 'published' | 'revoked';
  published_at: string;
  revoked_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface MockExamResult {
  id: string;
  mock_exam_id: string;
  student_id: string;
  raw_score: number | null;
  grade: number | null;
  listening_correct: number;
  listening_total: number;
  reading_correct: number;
  reading_total: number;
  type_analysis: Record<string, { correct: number; total: number; earned: number; points: number; accuracy: number | null; score_rate: number | null }>;
  teacher_comment: string | null;
  status: 'draft' | 'published';
  created_at: string;
  updated_at: string;
  student?: Pick<Student, 'id' | 'name' | 'school' | 'grade'> | Pick<Student, 'id' | 'name' | 'school' | 'grade'>[] | null;
  mock_exam_student_answer?: MockExamStudentAnswer[];
  mock_exam_report?: MockExamReport[] | MockExamReport | null;
}

export interface MockExamDetail {
  exam: MockExam;
  questions: MockExamQuestion[];
  results: MockExamResult[];
}

export interface StudentAnswer {
  id: string;
  week_score_id: string;
  exam_question_id: string;
  student_answer: number | null;
  student_answer_text: string | null;
  is_correct: boolean;
  needs_review: boolean;
  teacher_confirmed: boolean;
  ai_feedback: string | null;
  created_at: string;
  exam_question?: ExamQuestion;
}

export interface Attendance {
  manual_arrival?: boolean;
  scanned_at?: string | null;
  qr_partial?: boolean;
  qr_notice?: string | null;
  qr_review?: boolean;
  id: string;
  class_id: string;
  student_id: string;
  date: string;
  status: 'present' | 'late' | 'absent';
  note: string | null;
  created_at: string;
  student?: Student;
}

export type ClinicWeekday = 'mon' | 'tue' | 'wed' | 'thu' | 'fri' | 'sat' | 'sun';

export interface ClinicSlot {
  use_common?: boolean;
  class_id?: string | null;
  id: string;
  teacher_id: string;
  weekday: ClinicWeekday;
  starts_at: string;
  ends_at: string;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface ClinicEnrollment {
  id: string;
  teacher_id: string;
  student_id: string;
  clinic_slot_id: string;
  start_date: string;
  end_date: string | null;
  created_at: string;
  updated_at: string;
  clinic_slot?: ClinicSlot | null;
}

export interface ClinicAttendance {
  scanned_at: string | null;
  qr_review: boolean;
  id: string;
  teacher_id: string;
  student_id: string;
  clinic_slot_id: string;
  date: string;
  status: 'present' | 'absent';
  created_at: string;
  updated_at: string;
}

export interface ClinicStudent {
  id: string;
  name: string;
  phone: string | null;
  father_phone: string | null;
  mother_phone: string | null;
  school: string | null;
  grade: string | null;
  classes: { id: string; name: string }[];
}

export interface MessageLog {
  id: string;
  student_id: string;
  week_id: string;
  message: string;
  sent_at: string;
  student?: Student;
  week?: Week & { class?: Class };
}

export interface VocabWord {
  id: string
  week_id: string
  number: number
  passage_label: string | null
  english_word: string
  part_of_speech: string | null
  correct_answer: string | null
  synonyms: string[] | null
  antonyms: string[] | null
  derivatives: string | null
  source_row_index: number | null
  example_sentence: string | null
  example_translation: string | null
  example_source: string | null
  created_at: string
}

export interface StudentVocabAnswer {
  id: string
  week_score_id: string
  vocab_word_id: string
  student_answer: string | null
  is_correct: boolean
  created_at: string
  vocab_word?: VocabWord
}

// 채점 현황 조회용 집계 타입
export interface WeekScoreSummary {
  student_id: string;
  student_name: string;
  week_score_id: string | null;
  reading_correct: number | null;
  reading_total: number;
  vocab_correct: number | null;
  vocab_total: number;
  homework_done: number | null;
  homework_total: number;
  is_scored: boolean;
}

// 학부모 대시보드용 타입
export interface ShareData {
  student: Student;
  classes: Array<{
    class: Class;
    weeks: Array<{
      week: Week;
      score: WeekScore | null;
      answers: StudentAnswer[];
      questions: ExamQuestion[];
    }>;
  }>;
}
