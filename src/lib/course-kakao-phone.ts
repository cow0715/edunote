export function koreanKakaoMobile(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const phone = value.trim().replace(/[\s-]/g, '').replace(/^\+82/, '0')
  return /^01[016789]\d{7,8}$/.test(phone) ? phone : null
}
