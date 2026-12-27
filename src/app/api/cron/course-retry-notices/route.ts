import { syncAttendanceReceipts } from '@/lib/attendance-receipts'
import { removeExpiredClassSignup } from '@/lib/course-class-signup'
import { maintainCourseRetryDelivery } from '@/lib/course-retry-delivery'
import { recoverGrades } from '@/app/course/online/service'
import { syncDelivery } from '@/app/course/online/notice'

export const maxDuration=300

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET
  if (!secret || request.headers.get('authorization') !== 'Bearer ' + secret) {
    return new Response(null, { status: 401 })
  }
  try {
    await Promise.all([syncAttendanceReceipts(20),maintainCourseRetryDelivery(),recoverGrades(),syncDelivery(),removeExpiredClassSignup()])
    return new Response(null, { status: 204 })
  } catch {
    return new Response(null, { status: 503 })
  }
}
