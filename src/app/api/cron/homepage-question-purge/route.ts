import { timingSafeEqual } from 'node:crypto'
import { createServiceClient } from '@/lib/supabase/service'

export const maxDuration = 60

const batchSize = 10
const questionId = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/
const photoName = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}[.]webp$/
const headers = { 'Cache-Control': 'no-store' }

export async function GET(request: Request) {
  if (process.env.VERCEL_ENV !== 'production') return new Response(null, { status: 404, headers })

  const secret = process.env.CRON_SECRET
  const expected = Buffer.from(`Bearer ${secret ?? ''}`)
  const supplied = Buffer.from(request.headers.get('authorization') ?? '')
  if (!secret?.trim() || expected.length !== supplied.length || !timingSafeEqual(expected, supplied)) {
    return new Response(null, { status: 401, headers })
  }

  try {
    const db = createServiceClient()
    const { data: due, error } = await db.rpc('homepage_purge_due', { p_limit: batchSize })
    if (error || !Array.isArray(due)) throw new Error('Question purge queue unavailable')

    const results = await Promise.allSettled(due.map(async ({ id, photo }) => {
      if (typeof id !== 'string' || !questionId.test(id) ||
          (photo !== null && (typeof photo !== 'string' || !photoName.test(photo)))) return false
      if (photo !== null) {
        const { error: removeError } = await db.storage.from('homepage-inquiries').remove([photo])
        if (removeError) return false
      }
      const { data: finished, error: finishError } = await db.rpc('homepage_purge_finish', {
        p_id: id, p_photo: photo,
      })
      return !finishError && finished === true
    }))

    const completed = results.filter(result => result.status === 'fulfilled' && result.value).length
    return Response.json({ examined: due.length, completed }, {
      status: completed === due.length ? 200 : 503, headers,
    })
  } catch {
    return Response.json({ error: 'Question purge unavailable' }, { status: 503, headers })
  }
}
