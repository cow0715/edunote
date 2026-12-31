import { hasCronCredential, watchCron } from '@/lib/schedule-health'

export const dynamic = 'force-dynamic'

export const GET = watchCron('schedule-health', async request => {
  if (process.env.VERCEL_ENV !== 'production') return new Response(null, { status: 404 })
  return new Response(null, { status: hasCronCredential(request) ? 204 : 401 })
})
