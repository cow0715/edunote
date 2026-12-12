import { maintainCourseRetryDelivery } from '@/lib/course-retry-delivery'

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET
  if (!secret || request.headers.get('authorization') !== 'Bearer ' + secret) {
    return new Response(null, { status: 401 })
  }
  try {
    await maintainCourseRetryDelivery()
    return new Response(null, { status: 204 })
  } catch {
    return new Response(null, { status: 503 })
  }
}
