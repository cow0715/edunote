export function requiresCoursePhone() {
  return process.env.NODE_ENV !== 'development' ||
    !/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?\/api\/auth\/course\/callback$/.test(process.env.COURSE_KAKAO_REDIRECT_URI ?? '')
}

export function koreanKakaoMobile(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const phone = value.trim().replace(/[\s-]/g, '').replace(/^\+82/, '0')
  return /^01[016789]\d{7,8}$/.test(phone) ? phone : null
}
