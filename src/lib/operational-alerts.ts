import type { PdfImportKind } from './pdf-import/types'

export const operationalAreas = {
  schedule: '예약 작업',
  'grade-save': '채점 저장',
  'grade-confirm': '서술형 채점 확정',
  'exam-photo': '답안지 사진 저장·판독',
  'exam-photo-job': '답안지 채점 작업 저장',
  'vocab-photo': '단어 시험 사진 채점',
  'bank-questions-upload': '문제지 업로드',
  'bank-explanation-upload': '해설지 업로드',
  'week-answers-upload': '주차 정답 PDF 업로드',
  'book-pdf-upload': '교재 PDF 업로드',
  'vocab-upload': '단어장 업로드',
  'report-dispatch': '성적표 게시·발송',
  'kakao-delivery': '카카오톡 알림 발송',
  'week-confirm': '주차 정답 확정',
  'mock-metadata': '모의고사 문제지 등록',
  'mock-ocr': '모의고사 개별 답안 OCR',
  'mock-omr': '모의고사 일괄 OMR',
  'card-sms': '개별 성적표 문자',
  'mock-sms': '모의고사 성적표 문자',
  'alert-test': '운영 알림 테스트',
} as const

export type OperationalArea = keyof typeof operationalAreas

export const pdfWorkerFailureStages = {
  'prepare': 'PDF 작업 준비 실패',
  'teacher-lookup': '작업 소유자 확인 실패',
  'source-download': '원본 PDF 읽기 실패',
  'question-parse': '문항 추출 실패',
  'week-review-parse': '주차 정답 문항·근거 확인 실패',
  'week-review-write': '정답 검토 초안 저장 실패',
  'question-write': '문제은행 저장 실패',
  'exam-lookup': '해설을 연결할 시험 또는 문항 확인 실패',
  'explanation-parse': '해설·어휘 추출 실패',
  'explanation-write': '해설·어휘 저장 실패',
  'vocab-enrichment': '어휘 정보 보완 실패',
  'batch-processing': 'PDF 배치 처리 실패',
  'quality-check': '자동 복구 후에도 미완료 문항이 남음',
  'progress-write': 'PDF 작업 진행 상태 저장 실패',
  'finish-write': 'PDF 작업 완료 상태 저장 실패',
} as const

export type PdfWorkerFailureStage = keyof typeof pdfWorkerFailureStages
export type PdfWorkerFailure = 'worker-incomplete' | 'worker-batch-stopped' | 'worker-retries-exhausted' | 'worker-failed' | 'worker-finish-write'

export function isPdfWorkerFailureStage(value: unknown): value is PdfWorkerFailureStage {
  return typeof value === 'string' && Object.hasOwn(pdfWorkerFailureStages, value)
}

const pdfImportAreas = {
  bank_questions: 'bank-questions-upload',
  bank_explanation: 'bank-explanation-upload',
  week_answers: 'week-answers-upload',
  bank_book: 'book-pdf-upload',
} as const satisfies Record<PdfImportKind, OperationalArea>

export function pdfImportAlertArea(kind: PdfImportKind) {
  return pdfImportAreas[kind]
}

const pdfAreas = new Set<OperationalArea>(Object.values(pdfImportAreas))

export function isPdfWorkerFailure(area: OperationalArea, failure: unknown) {
  return pdfAreas.has(area) &&
    (failure === 'worker-incomplete' || failure === 'worker-batch-stopped' ||
      failure === 'worker-retries-exhausted' || failure === 'worker-failed' || failure === 'worker-finish-write')
}

export function isOperationalArea(value: unknown): value is OperationalArea {
  return typeof value === 'string' && Object.hasOwn(operationalAreas, value)
}

export function isProductionDeployment() {
  return process.env.VERCEL_ENV === 'production'
}
