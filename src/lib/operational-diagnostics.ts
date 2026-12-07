import { databaseErrorCode, SaveError } from './db/errors'
import { LlmError } from './llm/errors'
import { isJsonParseError } from './llm/json'

export const operationSteps = {
  'bundle-open': '교재 묶음 접수 시작', 'bundle-read': '교재 묶음 진행 정보 조회',
  'bundle-source': '교재 원본 읽기', 'bundle-reserve': '교재 DB 예약', 'bundle-attach': '교재 묶음 연결 저장',
  'bundle-register': '교재 처리 작업 등록', 'bundle-seal': '교재 묶음 접수 확정',
  'access-lookup': '강사·자료 접근 권한 DB 조회',
  'upload-sign': 'PDF 업로드 URL 발급',
  'upload-put': '브라우저에서 원본 PDF를 저장소로 전송',
  'draft-read': '정답 검토 초안 조회',
  'original-copy': '확정할 원본 PDF 보관',
  'confirm-rpc': '검토한 정답 DB 확정',
  'metadata-read': '시험지 문항·배점 분석',
  'key-read': '정답표 추가 판독',
  'questions-load': '채점 문항 조회',
  'questions-save': '모의고사 문항 저장',
  'exam-load': '시험 정보 조회',
  'students-load': '학생 명단 조회',
  'job-create': 'OCR 작업 생성',
  'job-update': 'OCR 작업 상태 저장',
  'omr-read': '답안지 OMR 판독',
  'score-save': '학생 성적 저장',
  'report-read': '발송할 성적표 조회',
  'report-publish': '성적표 게시',
  'sms-send': '문자 발송 접수',
  'sms-history': '문자 발송 이력 저장',
} as const

const causes = {
  timeout: '응답 시간 초과', network: '서버 간 연결 실패', authentication: '서비스 인증 실패',
  'rate-limit': '서비스 호출 한도 초과', configuration: '서버 설정 오류', provider: '외부 서비스 처리 오류',
  json: '판독 응답 JSON 해석 실패',
  'solapi-1020': 'Solapi 계정 인증 실패 (1020)', 'solapi-1024': 'Solapi 서버 오류 (1024)',
  'solapi-1030': 'Solapi 잔액 부족 (1030)', 'solapi-2230': 'Solapi 잔액 부족 (2230)',
  'statement-timeout': 'DB 쿼리 시간 초과·취소 (57014)', 'pool-timeout': 'DB 연결 풀 대기 시간 초과 (PGRST003)',
  'retries-exhausted': '문자 서비스 자동 재시도 소진',
  unknown: '상위 서비스가 세부 원인을 제공하지 않음',
} as const

const httpReasons: Record<number, string> = {
  401: '서비스 인증 거절', 403: '서비스 접근 거절', 404: '요청한 리소스 없음',
  429: '호출 한도 초과', 500: '상위 서비스 내부 오류', 502: '게이트웨이 응답 오류',
  503: '서비스 이용 불가', 504: '게이트웨이 시간 초과',
}

export type OperationStep = keyof typeof operationSteps
export function operationLabel(failure: string) {
  const [step, cause, extra] = failure.split('--')
  if (extra !== undefined) return undefined
  if (!Object.hasOwn(operationSteps, step)) return undefined
  const detail = Object.hasOwn(causes, cause) ? causes[cause as keyof typeof causes]
    : /^http-(?:4\d\d|5\d\d)$/.test(cause) ? `${httpReasons[Number(cause.slice(5))] ?? '상위 서비스 오류'} (HTTP ${cause.slice(5)})`
    : /^db-(?:[0-9]{2}[a-z0-9]{3}|pgrst\d{3})$/.test(cause) ? `DB 오류 ${cause.slice(3).toUpperCase()}` : undefined
  return detail ? `${operationSteps[step as OperationStep]} 실패\n원인 · ${detail}` : undefined
}

/** Return only bounded diagnostic codes. Never include SQL, provider text or identifiers. */
export function serviceFailureCause(error: unknown, source: 'db' | 'llm' | 'storage' | 'access') {
  const data = (error ?? {}) as { status?: unknown; statusCode?: unknown; cause?: { status?: unknown }; name?: string; message?: string }
  const status = Number(data.status ?? data.statusCode ?? data.cause?.status)
  const code = databaseErrorCode(error) ?? ''
  if (source === 'llm') {
    if (error instanceof LlmError) {
      if (['unsupported', 'input_limit', 'cancelled', 'refusal'].includes(error.kind) || [400, 413, 415, 422].includes(status)) return null
      return error.kind === 'provider' && status >= 500 && status < 600 ? `http-${status}` : error.kind.replaceAll('_', '-')
    }
    if (isJsonParseError(error)) return 'json'
    // Unreadable/password-protected PDFs and other file errors are not provider incidents.
    return null
  }
  if (source === 'storage' && [400, 413, 415, 422].includes(status) &&
      !/bucket not found/i.test(data.message ?? '')) return null
  if (source === 'db' && (error instanceof SaveError && error.status < 500 ||
      /^(?:22|23|P0001$|PGRST116$|42501$|40001$|40P01$|55P03$)/.test(code))) return null
  if (code === '57014') return 'statement-timeout'
  if (code === 'PGRST003') return 'pool-timeout'
  if (/timeout|timed out/i.test(data.message ?? '')) return 'timeout'
  if (/^(?:08|ECONN|ENOTFOUND|EAI_AGAIN)/.test(code) || /fetch failed|failed to fetch/i.test(data.message ?? '')) return 'network'
  if (Number.isInteger(status) && status >= 400 && status <= 599) return `http-${status}`
  if (/^(?:[0-9]{2}[A-Z0-9]{3}|PGRST\d{3})$/.test(code)) return `db-${code.toLowerCase()}`
  return 'unknown'
}
