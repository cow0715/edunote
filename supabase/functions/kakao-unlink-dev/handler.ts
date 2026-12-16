// @ts-expect-error The Deno runtime needs the explicit TypeScript extension.
import { createUnlinkWorker, webhookMember } from './worker.ts'

const app = '1688938'
const project = 'https://otlyfjciikngdoazjusq.supabase.co'
type Config = {
  url?: string
  serviceKey?: string
  keyDigest?: string
  waitUntil: (task: Promise<void>) => void
}

async function digest(text: string) {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
  return Array.from(new Uint8Array(bytes), n => n.toString(16).padStart(2, '0')).join('')
}

function sameDigest(actual: string, expected: string) {
  let difference = 0
  for (let i = 0; i < 64; i++) difference |= actual.charCodeAt(i) ^ expected.charCodeAt(i)
  return difference === 0
}

const reply = (status: number) => new Response(null, { status, headers: { 'Cache-Control': 'no-store' } })

// This is a development-only HTTPS entry point. Never forward the incoming
// Authorization header to the database or persist the provider credential.
export function devUnlinkHandler(config: Config) {
  const { url, serviceKey, keyDigest, waitUntil } = config
  return async (request: Request) => {
    if (request.method !== 'POST') return reply(405)
    if (url !== project || !serviceKey || !keyDigest || !/^[a-f0-9]{64}$/.test(keyDigest)) return reply(503)
    const key = request.headers.get('authorization')?.match(/^KakaoAK ([a-fA-F0-9]{32})$/)?.[1]
    if (!key || !sameDigest(await digest(key), keyDigest)) return reply(401)
    const member = await webhookMember(request, app).catch(() => undefined)
    if (!member) return reply(400)

    const rpc = async <T>(name: string, args: Record<string, string | boolean | null>): Promise<T> => {
      const response = await fetch(project + '/rest/v1/rpc/' + name, {
        method: 'POST', redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(5000),
        headers: { 'Content-Type': 'application/json', apikey: serviceKey, Authorization: 'Bearer ' + serviceKey },
        body: JSON.stringify(args),
      })
      if (!response.ok) throw new Error('Unlink RPC failed')
      return response.status === 204 ? null as T : await response.json()
    }
    const worker = createUnlinkWorker({
      rpc,
      // Same owner calculation and guarded RPC as homepage/ask-session.ts.
      unlinkAskAccount: async id => {
        await rpc('homepage_unlink_ask', { p_owner: await digest('homepage-question:' + id) })
      },
    })
    const enqueue = () => worker.enqueueUnlink(app, member)
    const pending = enqueue().catch(() => undefined)
    let timer: ReturnType<typeof setTimeout> | undefined
    const saved = await Promise.race([
      pending, new Promise<undefined>(resolve => { timer = setTimeout(() => resolve(undefined), 1400) }),
    ])
    clearTimeout(timer)
    if (saved !== null) {
      waitUntil((async () => {
        let id: string | null | undefined = saved
        try {
          // The unique owner constraint also handles a lost response to the first insert.
          if (id === undefined) id = await enqueue()
          if (id) await worker.processUnlink({ app, key }, id)
        } catch {
          // If the local Share server is offline, reclaim this job after its one-minute lease.
          // Pending work also remains available to Share's authenticated retry endpoint.
          console.error('[kakao-unlink-dev] retry scheduled')
          await new Promise(resolve => setTimeout(resolve, 61000))
          try {
            const retry = id ?? await enqueue()
            if (retry) await worker.processUnlink({ app, key }, retry)
          } catch {
            console.error('[kakao-unlink-dev] retry failed')
          }
        }
      })())
    }
    return reply(200)
  }
}
