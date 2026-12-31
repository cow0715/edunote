import { watchCron } from '@/lib/schedule-health'
import { authorized, processUnlink, unlinkSettings } from '@/lib/kakao-unlink'

export const maxDuration = 60

export const GET = watchCron('kakao-unlink', run)

async function run(request: Request) {
  if (request.method !== 'GET') return new Response(null, { status: 405 })
  const settings = unlinkSettings()
  if (!settings) return new Response(null, { status: 404 })
  if (!authorized(request, 'Bearer', process.env.CRON_SECRET)) return new Response(null, { status: 401 })

  const deadline = Date.now() + 40000
  let failures = 0
  for (let n = 0; n < 50 && Date.now() < deadline; n++) {
    try {
      if (!await processUnlink(settings, null)) break
    } catch {
      failures++
      // The lease keeps this job out of the next claim. Avoid hammering an unavailable DB.
      if (failures >= 3) break
    }
  }
  return new Response(null, { status: failures ? 503 : 204 })
}
