// Shared between the Share server and the development Edge Function.
// Only the authenticated caller chooses the app and provides database access.
export type Settings = { app: string; key: string }
type Job = { id: string; lease: string; kakao_id: string; confirmed: boolean }
export const identifier = /^[1-9][0-9]{0,18}$/
const referrers = new Set([
  'ACCOUNT_DELETE', 'FORCED_ACCOUNT_DELETE', 'UNLINK_FROM_ADMIN',
  'UNLINK_FROM_APPS', 'INCOMPLETE_SIGN_UP',
])

// No account ID from a cookie, client JSON, or a mixture of query and form fields.
export async function webhookMember(request: Request, app: string) {
  const url = new URL(request.url)
  let fields = url.searchParams
  if (request.method === 'POST') {
    if (url.search || request.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !==
      'application/x-www-form-urlencoded' || Number(request.headers.get('content-length')) > 4096) return
    const body = await request.text()
    if (body.length > 4096) return
    fields = new URLSearchParams(body)
  } else if (request.method !== 'GET') return
  if (['app_id', 'user_id', 'referrer_type'].some(k => fields.getAll(k).length !== 1)) return
  const id = fields.get('user_id')!
  if (fields.get('app_id') === app && identifier.test(id) && referrers.has(fields.get('referrer_type')!)) return id
}

export async function kakao(path: string, authorization: string, form?: URLSearchParams) {
  const response = await fetch('https://kapi.kakao.com' + path, {
    method: form ? 'POST' : 'GET', cache: 'no-store', redirect: 'error',
    signal: AbortSignal.timeout(4000), headers: { Authorization: authorization }, body: form,
  })
  return { status: response.status, data: await response.json() }
}

export function memberId(id: unknown) {
  if (typeof id === 'number' && Number.isSafeInteger(id) && id > 0) return String(id)
  if (typeof id === 'string' && identifier.test(id)) return id
}

// The legacy unlink webhook has no event time or unique event ID. A current link
// overrides delayed deliveries. Failures and other Kakao errors never authorize deletion.
async function disconnected(key: string, member: string) {
  const { status, data } = await kakao('/v2/user/me', 'KakaoAK ' + key, new URLSearchParams({
    target_id_type: 'user_id', target_id: member, property_keys: '["has_signed_up"]',
  }))
  if (status === 400 && data?.code === -101) return true
  if (status === 200 && memberId(data?.id) === member) return false
  throw new Error('Kakao link state unavailable')
}

type Dependencies = {
  rpc: <T>(name: string, args: Record<string, string | boolean | null>) => Promise<T>
  unlinkAskAccount: (id: string) => Promise<void>
  wait?: (ms: number) => Promise<unknown>
}

function delay(ms: number) {
  return new Promise<void>(resolve => setTimeout(resolve, ms))
}

export function createUnlinkWorker({ rpc, unlinkAskAccount, wait = delay }: Dependencies) {
  function enqueueUnlink(app: string, member: string) {
    return rpc<string | null>('queue_kakao_unlink', { p_app: app, p_kakao: member })
  }

  async function claim(app: string, id: string | null) {
    const job = await rpc<Job | null>('claim_kakao_unlink', { p_app: app, p_id: id })
    if (job && (!job.lease || !job.id || (id && job.id !== id) ||
      !identifier.test(job.kakao_id) || typeof job.confirmed !== 'boolean')) {
      throw new Error('Invalid Kakao unlink job')
    }
    return job
  }

  const confirm = (job: Job, unlinked: boolean) => rpc<boolean>('verify_kakao_unlink', {
    p_id: job.id, p_lease: job.lease, p_unlinked: unlinked,
  })

  async function finish(job: Job, key: string) {
    if (!job.confirmed) {
      const absent = await disconnected(key, job.kakao_id)
      const accepted = await confirm(job, absent)
      if (!absent || !accepted) return
      job.confirmed = true
    }
    // The homepage RPC consumes the confirmation and revokes course credentials
    // in the same transaction. It also works with homepage sign-in paused.
    await unlinkAskAccount(job.kakao_id)
  }

  async function processUnlink(settings: Settings, id: string | null) {
    const job = await claim(settings.app, id)
    if (!job) return false
    try {
      await finish(job, settings.key)
    } catch {
      // One quick retry for a transient outage. Cron reclaims interrupted jobs.
      await wait(350)
      await finish(job, settings.key)
    }
    return true
  }

  return { enqueueUnlink, processUnlink, claim, confirm }
}
