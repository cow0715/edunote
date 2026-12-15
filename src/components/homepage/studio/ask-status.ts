import type { AskStatus } from './site'

const pending = new Map<string, Promise<AskStatus>>()

async function requestStatus(url: string): Promise<AskStatus> {
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), 4000)
  try {
    const response = await fetch(url, {
      credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer', signal: controller.signal,
    })
    if (!response.ok) return 'offline'
    const data = await response.json()
    return data?.status === 'ready' || data?.status === 'paused' ? data.status : 'offline'
  } catch {
    return 'offline'
  } finally {
    clearTimeout(timeout)
  }
}

// A restored tab may receive both pageshow and visibilitychange. Share one request
// and leave subsequent caching to the endpoint's short HTTP lifetime.
export function readAskStatus(url = '/teacher/ask-status'): Promise<AskStatus> {
  const running = pending.get(url)
  if (running) return running
  const request = requestStatus(url).finally(() => pending.delete(url))
  pending.set(url, request)
  return request
}
