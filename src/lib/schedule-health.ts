import { timingSafeEqual } from 'node:crypto'
import { reportOperationalFailure } from './report-operational-failure'
import { createServiceClient } from './supabase/service'

import { schedules } from './schedule-names'

type Job = Exclude<keyof typeof schedules, 'lesson-notices'>
type Outcome = 'ok' | 'failed' | 'skipped'

export function hasCronCredential(request: Request) {
  const secret = process.env.CRON_SECRET
  if (!secret) return false
  const actual = Buffer.from(request.headers.get('authorization') ?? '')
  const expected = Buffer.from('Bearer ' + secret)
  return actual.length === expected.length && timingSafeEqual(actual, expected)
}

// Call only after the route authenticated the scheduler. Never retry business work.
export async function observeSchedule(job: Job, outcome: Outcome) {
  if (process.env.VERCEL_ENV !== 'production' || process.env.NODE_ENV !== 'production') return
  if (outcome === 'failed' && job !== 'kakao-alerts') {
    reportOperationalFailure('schedule', job + '-failed')
  }
  try {
    const { data, error } = await createServiceClient().rpc('observe_schedule', {
      p_job: job, p_result: outcome,
    }).abortSignal(AbortSignal.timeout(2500))
    if (error || !Array.isArray(data)) throw Error('unavailable')
    for (const row of data) {
      if (row.reason === 'overdue' && typeof row.problem === 'string' && Object.hasOwn(schedules, row.problem)) {
        reportOperationalFailure('schedule', row.problem + '-overdue')
      }
    }
  } catch {
    reportOperationalFailure('schedule', 'record-failed')
  }
}

export function watchCron(job: Exclude<Job, 'talk-reviews'>, run: (request: Request) => Promise<Response>) {
  return async function GET(request: Request) {
    if (!hasCronCredential(request)) return run(request)
    let response: Response
    try {
      response = await run(request)
    } catch (error) {
      await observeSchedule(job, 'failed')
      throw error
    }
    const skipped = job === 'maintenance' && process.env.HOMEPAGE_ASK_PURGE_ENABLED !== 'true' ||
      job === 'rotate-share-tokens' && response.ok &&
        (await response.clone().json().catch(() => null))?.skipped === true
    await observeSchedule(job, !response.ok ? 'failed' : skipped ? 'skipped' : 'ok')
    return response
  }
}
