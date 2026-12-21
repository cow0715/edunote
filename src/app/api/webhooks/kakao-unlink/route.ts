import { after } from 'next/server'
import { authorized, enqueueUnlink, processUnlink, unlinkSettings, webhookMember } from '@/lib/kakao-unlink'

export const maxDuration = 60
const respond = (status: number) => new Response(null, { status, headers: { 'Cache-Control': 'no-store' } })

async function receive(request: Request) {
  const settings = unlinkSettings()
  if (!settings) return respond(503)
  if (!authorized(request, 'KakaoAK', settings.key)) return respond(401)
  const member = await webhookMember(request, settings.app).catch(() => undefined)
  if (!member) return respond(400)

  // Start persistence before acknowledging. Kakao expects 200 within 3 seconds
  // even for an unknown account or a downstream error.
  const saved = enqueueUnlink(settings.app, member).catch(() => undefined)
  let timer: ReturnType<typeof setTimeout> | undefined
  const result = await Promise.race([
    saved, new Promise<undefined>(resolve => { timer = setTimeout(() => resolve(undefined), 1600) }),
  ])
  clearTimeout(timer)
  if (result !== null) {
    after(async () => {
      try {
        // A second insert is safe even if the first response was lost.
        const id = result ?? await enqueueUnlink(settings.app, member)
        if (id) await processUnlink(settings, id)
      } catch {
        // Never include request details, keys or provider responses in logs.
        console.error('[kakao-unlink] persistence or cleanup failed')
      }
    })
  }
  return respond(200)
}

export { receive as POST, receive as GET }
