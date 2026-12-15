import type { Metadata } from 'next'
import { brand } from '@/components/homepage/content'

const title = brand + ' | 수능 영어 강의 안내'
const description = '추지혜 선생님의 수능 영어 커리큘럼과 교재, 지역별 시간표, 출강 학원과 수강 문의처를 확인하세요.'
const site = new URL(process.env.TEACHER_SITE_URL || process.env.NEXT_PUBLIC_HOMEPAGE_URL || 'https://chujihye.pages.dev/')
const image = { url: new URL('/share.png', site), width: 1200, height: 630, alt: title }

export const metadata: Metadata = {
  title: { default: title, template: '%s | ' + brand },
  description,
  // Pages hosts the indexed homepage. EduNote previews and their sample content stay out of search.
  robots: { index: false, follow: false, noarchive: true },
  icons: { icon: '/teacher/book.svg' },
  openGraph: {
    title, description, locale: 'ko_KR', type: 'website', siteName: brand,
    url: site, images: [image],
  },
  twitter: { card: 'summary_large_image', title, description, images: [image] },
}

export default function TeacherLayout({ children }: { children: React.ReactNode }) {
  return children
}
