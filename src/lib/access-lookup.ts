import { alreadyReported, reportServiceFailure } from './report-operational-failure'
import type { OperationalArea } from './operational-alerts'

export class AccessLookupUnavailable extends Error {
  response() { return alreadyReported(Response.json({ error: '접근 권한 조회 서비스를 이용할 수 없습니다.' }, { status: 503 })) }
}

export function checkAccessLookup(area: OperationalArea | undefined, error: { code?: string } | null) {
  if (!area || !error || ['PGRST116', '22P02'].includes(error.code ?? '')) return
  reportServiceFailure(area, 'access-lookup', error, 'access')
  throw new AccessLookupUnavailable()
}

export function withAccessLookupResponse<T extends unknown[]>(handler: (...args: T) => Promise<Response>) {
  return async (...args: T) => {
    try { return await handler(...args) } catch (error) {
      if (error instanceof AccessLookupUnavailable) return error.response()
      throw error
    }
  }
}
