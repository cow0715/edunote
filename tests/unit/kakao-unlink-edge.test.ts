import { createHash } from 'node:crypto'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { devUnlinkHandler } from '../../supabase/functions/kakao-unlink-dev/handler'

const url = 'https://otlyfjciikngdoazjusq.supabase.co'
const hook = url + '/functions/v1/kakao-unlink-dev'
const rpc = url + '/rest/v1/rpc/'
const kakao = 'https://kapi.kakao.com/v2/user/me'
const hash = (value: string) => createHash('sha256').update(value).digest('hex')
const admin = 'abc01234'.repeat(4)
const authorization = 'KakaoAK ' + admin
const serviceKey = 'test.service.key'
const app = '1688938'
const user = '421337'
const id = '7db31d71-60df-412a-918a-062d28dac815'
const lease = '790fed15-3ffc-4b13-be85-49dd6aaff2de'
const job = { id, lease, kakao_id: user, confirmed: false }
const form = 'app_id=' + app + '&user_id=' + user + '&referrer_type=UNLINK_FROM_APPS'
const pending: Promise<void>[] = []
const config = {
  url, serviceKey, keyDigest: hash(admin),
  waitUntil: (task: Promise<void>) => { pending.push(task) },
}
const network = vi.fn()
const requests: { url: string; method: string; headers: Headers; body: string }[] = []
const post = (body = form, credential = authorization, type = 'application/x-www-form-urlencoded') =>
  new Request(hook, { method: 'POST', headers: { authorization: credential, 'content-type': type }, body })

beforeEach(() => {
  pending.length = 0
  requests.length = 0
  network.mockReset().mockRejectedValue(new Error('Unplanned fetch'))
  vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = new Request(input, init)
    requests.push({
      url: request.url, method: request.method, headers: request.headers, body: await request.text(),
    })
    return network()
  })
})
afterEach(async () => {
  await Promise.all(pending)
  vi.unstubAllGlobals()
})

it.each([
  { url: undefined }, { url: 'https://other.supabase.co' }, { url: url + '.example.org' },
  { serviceKey: undefined }, { keyDigest: undefined }, { keyDigest: 'invalid' },
])('rejects missing settings and non-development projects before any request #%#', async overrides => {
  expect((await devUnlinkHandler({ ...config, ...overrides })(post())).status).toBe(503)
  expect(requests).toEqual([])
  expect(pending).toEqual([])
})

it('only accepts POST delivery', async () => {
  const req = new Request(hook + '?' + form, { headers: { authorization } })
  expect((await devUnlinkHandler(config)(req)).status).toBe(405)
  expect(requests).toEqual([])
})

it.each(['', 'Bearer ' + admin, 'KakaoAK ' + 'a'.repeat(32), 'KakaoAK ' + hash(admin), 'KakaoAK ' + admin + '0'])(
  'rejects missing, malformed and mismatched authorization #%#', async value => {
    const response = await devUnlinkHandler(config)(post(form, value))
    expect(response.status).toBe(401)
    expect(await response.text()).not.toContain(admin)
    expect(requests).toEqual([])
    expect(pending).toEqual([])
  },
)

it.each([
  { body: form.replace(app, '1688937') }, { body: form.replace(user, '0') }, { body: form + '&user_id=999' },
  { body: form.replace('UNLINK_FROM_APPS', 'UNKNOWN') }, { body: form, type: 'application/json' },
])('rejects invalid or ambiguous payloads #%#', async ({ body, type }) => {
  const response = await devUnlinkHandler(config)(post(body, authorization, type))
  expect(response.status).toBe(400)
  expect(requests).toEqual([])
  expect(pending).toEqual([])
})

async function deliver() {
  const response = await devUnlinkHandler(config)(post())
  expect(response.status).toBe(200)
  const visible = JSON.stringify([...response.headers]) + await response.text()
  for (const value of [admin, serviceKey, user, config.keyDigest, id, lease]) {
    expect(visible).not.toContain(value)
  }
  await Promise.all(pending)
}

it('keeps provider and database credentials separate and submits only the owner digest to cleanup', async () => {
  network.mockResolvedValueOnce(Response.json(id))
    .mockResolvedValueOnce(Response.json(job))
    .mockResolvedValueOnce(Response.json({ code: -101 }, { status: 400 }))
    .mockResolvedValueOnce(Response.json(true))
    .mockResolvedValueOnce(new Response(null, { status: 204 }))
  await deliver()
  expect(requests.map(req => req.url)).toEqual([
    rpc + 'queue_kakao_unlink', rpc + 'claim_kakao_unlink', kakao,
    rpc + 'verify_kakao_unlink', rpc + 'homepage_unlink_ask',
  ])
  expect(requests.every(req => req.method === 'POST')).toBe(true)
  const provider = requests[2]
  expect(provider.headers.get('authorization')).toBe(authorization)
  expect(provider.headers.get('apikey')).toBeNull()
  expect(JSON.stringify([...provider.headers]) + provider.body).not.toContain(serviceKey)
  expect(Object.fromEntries(new URLSearchParams(provider.body))).toMatchObject({ target_id: user, target_id_type: 'user_id' })
  const db = requests.filter(req => req.url.startsWith(rpc))
  for (const req of db) {
    expect(req.headers.get('apikey')).toBe(serviceKey)
    expect(req.headers.get('authorization')).toBe('Bearer ' + serviceKey)
    expect(JSON.stringify([...req.headers]) + req.body).not.toContain(admin)
  }
  expect(db.map(req => JSON.parse(req.body))).toEqual([
    { p_app: app, p_kakao: user }, { p_app: app, p_id: id },
    { p_id: id, p_lease: lease, p_unlinked: true }, { p_owner: hash('homepage-question:' + user) },
  ])
})

it('drops a delayed event when Kakao reports an existing link and never calls the cleanup RPC', async () => {
  network.mockResolvedValueOnce(Response.json(id))
    .mockResolvedValueOnce(Response.json(job))
    .mockResolvedValueOnce(Response.json({ id: Number(user) }))
    .mockResolvedValueOnce(Response.json(false))
  await deliver()
  expect(requests.map(req => req.url)).toEqual([
    rpc + 'queue_kakao_unlink', rpc + 'claim_kakao_unlink', kakao, rpc + 'verify_kakao_unlink',
  ])
  expect(JSON.parse(requests[3].body)).toEqual({ p_id: id, p_lease: lease, p_unlinked: false })
})

it('acknowledges a completed job without requesting Kakao data', async () => {
  network.mockResolvedValueOnce(Response.json(null))
  await deliver()
  expect(requests.map(req => req.url)).toEqual([rpc + 'queue_kakao_unlink'])
})
