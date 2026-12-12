import { readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { z } from 'zod'
import { err, ok } from '@/lib/api'
import { requireCostAdmin } from '@/lib/costs/admin'

/** Local administrator setup only. Never available on a production deployment. */
export async function POST(request: Request) {
  const url = new URL(request.url)
  if (process.env.NODE_ENV !== 'development' || !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)) return err('찾을 수 없습니다.', 404)
  if (request.headers.get('origin') !== url.origin) return err('허용되지 않은 요청입니다.', 403)
  const denied = await requireCostAdmin()
  if (denied) return denied
  const body = z.union([
    z.object({ key: z.string().min(20).max(400).regex(/^sk-ant-[a-zA-Z0-9_-]+$/) }),
    z.object({ provider: z.literal('naver'), access: z.string().min(10).max(200).regex(/^[a-zA-Z0-9_-]+$/), secret: z.string().min(10).max(400).regex(/^[a-zA-Z0-9_+/=-]+$/) }),
  ]).safeParse(await request.json().catch(() => null))
  if (!body.success) return err('키 형식을 확인해 주세요.')
  try {
    const file = path.join(process.cwd(), '.env.local')
    const previous = await readFile(file, 'utf8')
    const values = 'provider' in body.data ? { NCP_BILLING_ACCESS_KEY: body.data.access, NCP_BILLING_SECRET_KEY: body.data.secret } : { ANTHROPIC_ADMIN_KEY: body.data.key }
    let next = previous
    for (const [name, value] of Object.entries(values)) {
      const line = `${name}=${JSON.stringify(value).replace(/\$/g, '\\$')}`
      const pattern = new RegExp(`^${name}=.*$`, 'm')
      next = pattern.test(next) ? next.replace(pattern, () => line) : `${next}\n${line}\n`
    }
    await writeFile(file, next, { mode: 0o600 })
    Object.assign(process.env, values)
    return ok({ saved: true })
  } catch { return err('로컬 서버에 저장하지 못했습니다.', 503) }
}
