import { koreanKakaoMobile } from './course-kakao-phone'

export function developmentRecipient() {
  if (process.env.NODE_ENV !== 'development' ||
      process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/$/,'') !== 'https://otlyfjciikngdoazjusq.supabase.co') return null
  return koreanKakaoMobile(process.env.COURSE_TEST_PHONE)
}

export function allowedCourseRecipient(phone:string) {
  const normalized=koreanKakaoMobile(phone)
  return !!normalized && (process.env.NODE_ENV!=='development'||normalized===developmentRecipient())
}
