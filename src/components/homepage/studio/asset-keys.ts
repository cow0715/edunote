// Shared by the public renderer and the server-only course post reader.
export function safeLink(value: string, kakao = false) {
  try {
    const url = new URL(value)
    if (url.protocol !== 'https:' || url.username || url.password) return ''
    if (kakao && !['pf.kakao.com', 'open.kakao.com'].includes(url.hostname)) return ''
    return url.href
  } catch { return '' }
}

export const isAsset = (id: string) => /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(id)

export const imageBucket = 'homepage-images'
export const isFile = (name: string) => name.endsWith('.webp') && isAsset(name.slice(0, -5))
