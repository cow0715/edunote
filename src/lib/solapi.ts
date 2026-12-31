import { SolapiMessageService } from 'solapi'
import { recordUsage } from './costs/record'
import { developmentRecipient } from './course-delivery-guard'

const apiKey = process.env.SOLAPI_API_KEY!
const apiSecret = process.env.SOLAPI_API_SECRET!
const sender = process.env.SOLAPI_SENDER!

export type SendTarget = {
  studentId: string
  studentName: string
  recipientLabel: string  // '어머니' | '아버지' | '학생'
  phone: string
  message: string
  scheduledDate?: string  // ISO8601, e.g. '2026-04-05T09:00:00+09:00'
}

export type SendResult = {
  studentId: string
  studentName: string
  recipientLabel: string
  phone: string
  message: string
  providerId?:string
  success: boolean
  error?: string
}

function rejectedMessageCause(messages: ReadonlyArray<{ statusCode: string }> = []) {
  const code = messages.find(m => ['1020', '1024', '1030', '2230'].includes(m.statusCode))?.statusCode
  return code ? `solapi-${code}` : undefined
}

function solapiFailureCause(error: unknown) {
  // The SDK exposes tagged errors internally and converts send() rejections to named JS Errors.
  if (!error || typeof error !== 'object') return undefined
  const failure = error as { _tag?: string; name?: string; httpStatus?: number; errorCode?: string; failedMessageList?: { statusCode: string }[] }
  const kind = failure._tag ?? failure.name
  const status = failure.httpStatus
  if (kind === 'MessageNotReceivedError' && Array.isArray(failure.failedMessageList)) return rejectedMessageCause(failure.failedMessageList)
  if (kind === 'ApiKeyError') return 'authentication'
  if (kind === 'NetworkError') return 'network'
  if (kind === 'DefaultError' && failure.errorCode === 'RequestFailedAfterRetryError') return 'retries-exhausted'
  if (kind === 'ServerError') return status && status >= 500 && status <= 599 ? `http-${status}` : 'provider'
  if ((kind === 'ClientError' || kind === 'ApiError') && status && [401, 403, 429].includes(status)) return `http-${status}`
}

export function isSolapiProviderFailure(error: unknown) {
  return !!solapiFailureCause(error)
}

export async function sendMessages(targets: SendTarget[], onProviderFailure?: (cause: string) => void): Promise<SendResult[]> {
  // Preview builds also set NODE_ENV=production. Reject a mixed batch before
  // contacting the provider, including when a scheduled send was requested.
  const production = process.env.VERCEL_ENV === 'production' && process.env.NODE_ENV === 'production'
  if (!production) {
    const local = !process.env.VERCEL_ENV || process.env.VERCEL_ENV === 'development'
    const recipient = local ? developmentRecipient() : null
    if (!recipient || targets.some(t => t.phone.replace(/-/g, '') !== recipient)) {
      return targets.map(t => ({ ...t, success: false, error: '이 환경에서는 해당 번호로 문자를 보낼 수 없습니다.' }))
    }
  }
  const service = new SolapiMessageService(apiKey, apiSecret)

  const settled = await Promise.allSettled(
    targets.map((t) =>
      service.send(
        [{ from: sender, to: t.phone.replace(/-/g, ''), text: t.message }],
        t.scheduledDate ? { scheduledDate: t.scheduledDate } : undefined
      )
    )
  )

  if (onProviderFailure) {
    for (const result of settled) {
      const cause = result.status === 'rejected' ? solapiFailureCause(result.reason) : rejectedMessageCause(result.value.failedMessageList)
      if (cause) {
        onProviderFailure(cause)
        break
      }
    }
  }
  await recordUsage({ provider: 'solapi', feature: '문자 발송 요청', units: targets.length })
  return targets.map((t, i) => {
    const result = settled[i]
    if (result.status === 'fulfilled') {
      const failed = result.value.failedMessageList ?? []
      if (failed.length > 0) {
        const f = failed[0] as { statusMessage?: string; reason?: string }
        return { ...t, success: false, error: f.statusMessage ?? f.reason ?? '발송 실패' }
      }
      return { ...t, success: true,providerId:result.value.groupInfo?.groupId }
    }
    const msg = result.reason instanceof Error ? result.reason.message : '발송 실패'
    return { ...t, success: false, error: msg }
  })
}
