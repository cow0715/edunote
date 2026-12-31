export type NoticeInfo = {
  id: string
  title: string
  category: string
  date: string
  text: string
  link: string
  linkCount?: number
  imageCount?: number
  extraLinks?: string[]
  extraFiles?: {name: string; type: string}[]
  file: {name: string; type: string} | null
  images: {asset: string; alt: string}[]
  pinned: boolean
}

// Dates, question numbers and ranges must not place a resource in a single week.
export function resourceWeek(post: Pick<NoticeInfo, 'title' | 'category' | 'file' | 'extraFiles'>): number | null {
  let week: number | null = null
  for (const value of [post.category, post.title, post.file?.name ?? '', ...(post.extraFiles ?? []).map(f => f.name)]) {
    const text = value.normalize('NFKC')
    if (/\d\s*[-~–—,·/.]\s*\d+\s*주차|week\s*\d+\s*[-~–—,·/.]\s*\d/i.test(text)) return null
    const labels = /(?:제\s*)?(\d+)\s*주차(?![a-z0-9장])|(?:^|[^a-z0-9])week\s*(\d+)(?![a-z0-9])/gi
    for (const match of text.matchAll(labels)) {
      const number = Number(match[1] ?? match[2])
      if (!Number.isSafeInteger(number) || number < 1 || (week !== null && week !== number)) return null
      week = number
    }
  }
  return week
}

export function autoNotice(post: Pick<NoticeInfo, 'pinned' | 'category'>): boolean {
  return post.pinned && ['필독', '중요'].includes(post.category.trim())
}

export async function noticeFingerprint(post: NoticeInfo, readerKey: string): Promise<string> {
  if (!readerKey?.trim()) return ''
  try {
    // Fixed field order makes the digest independent of JSON object key order.
    const data = JSON.stringify([
      readerKey, post.id, post.title, post.category, post.date, post.text, post.link, post.pinned,
      post.file && [post.file.name, post.file.type], post.images.map(({asset, alt}) => [asset, alt]),
      ...(post.extraFiles ?? []).map(f => [f.name, f.type]), ...(post.extraLinks ?? []),
    ])
    const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(data))
    return Array.from(new Uint8Array(hash, 0, 16), byte => byte.toString(16).padStart(2, '0')).join('')
  } catch {
    return ''
  }
}

const readKey = 'edunote:notice-read:v1'
const limit = 150
const isDigest = (value: unknown): value is string => typeof value === 'string' && /^[a-f0-9]{32}$/.test(value)

function readList(): string[] {
  try {
    const saved: unknown = JSON.parse(window.localStorage.getItem(readKey) ?? '[]')
    return Array.isArray(saved) ? saved.filter(isDigest).slice(-limit) : []
  } catch {
    return []
  }
}

export function wasRead(fingerprint: string): boolean {
  return isDigest(fingerprint) && readList().includes(fingerprint)
}

export function markRead(fingerprint: string): void {
  if (!isDigest(fingerprint)) return
  try {
    const recent = readList().filter(item => item !== fingerprint)
    recent.push(fingerprint)
    window.localStorage.setItem(readKey, JSON.stringify(recent.slice(-limit)))
  } catch {
    // Browsers may block storage or be out of space. The notice remains accessible.
  }
}
