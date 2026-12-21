import 'server-only'
import { timingSafeEqual } from 'node:crypto'
import { setTimeout as wait } from 'node:timers/promises'
import { unlinkAskAccount } from '@/app/api/homepage/ask-session'
import { createServiceClient } from '@/lib/supabase/service'
import { createUnlinkWorker, identifier, kakao, memberId, type Settings } from '../../supabase/functions/kakao-unlink-dev/worker'

export { webhookMember } from '../../supabase/functions/kakao-unlink-dev/worker'

export function unlinkSettings(): Settings | null {
  const app = process.env.COURSE_KAKAO_APP_ID
  const key = process.env.COURSE_KAKAO_ADMIN_KEY
  return app && identifier.test(app) && key && !/\s/.test(key) ? { app, key } : null
}

export function authorized(request: Request, scheme: 'Bearer' | 'KakaoAK', secret?: string) {
  if (!secret) return false
  const actual = Buffer.from(request.headers.get('authorization') ?? '')
  const expected = Buffer.from(scheme + ' ' + secret)
  return actual.length === expected.length && timingSafeEqual(actual, expected)
}

async function rpc<T>(name: string, args: Record<string, string | boolean | null>): Promise<T> {
  const { data, error } = await createServiceClient().rpc(name, args)
  if (error) throw new Error('Kakao unlink database operation failed')
  return data
}

const { enqueueUnlink, processUnlink, claim, confirm } = createUnlinkWorker({ rpc, unlinkAskAccount, wait })
export { enqueueUnlink, processUnlink }

// Server-only entrypoint for an explicit in-service unlink with a fresh OAuth
// access token. Never persist the token or retry the destructive provider call.
export async function unlinkKakaoWithAccessToken(accessToken: string) {
  const settings = unlinkSettings()
  if (!settings || !accessToken) throw new Error('Kakao unlink not configured')
  const auth = 'Bearer ' + accessToken
  const info = await kakao('/v1/user/access_token_info', auth)
  const member = memberId(info.data?.id)
  if (info.status !== 200 || !member || String(info.data.app_id) !== settings.app ||
    !Number.isFinite(info.data.expires_in) || info.data.expires_in <= 0) throw new Error('Invalid Kakao account')
  // Persist a status check first. Even a lost provider response is recoverable.
  const id = await enqueueUnlink(settings.app, member)
  const job = id && await claim(settings.app, id)
  if (!job || job.confirmed || job.kakao_id !== member) throw new Error('Kakao unlink pending')
  const result = await kakao('/v1/user/unlink', auth, new URLSearchParams())
  if (result.status !== 200 || memberId(result.data?.id) !== member) throw new Error('Kakao unlink not confirmed')
  if (!await confirm(job, true)) throw new Error('Kakao login changed')
  await unlinkAskAccount(member)
}
