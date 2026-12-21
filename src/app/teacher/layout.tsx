import type { Metadata } from 'next'
import { brand } from '@/components/homepage/content'

const title = '추지혜 영어 | 출제자의 시선'
const description = '전국연합학력평가 고3 출제위원 출신 추지혜의 수능 영어. 마포·목동·성북 수능 정규반, 시즌1 추세전환부터 시즌4 필승지혜까지 1년 커리큘럼.'
const site = new URL(process.env.TEACHER_SITE_URL || process.env.NEXT_PUBLIC_HOMEPAGE_URL || 'https://chujihye.pages.dev/')
const image = { url: process.env.NODE_ENV === 'development' ? new URL('/teacher/season/social.png', 'http://127.0.0.1:3087') : new URL('/share.png', site), width: 1200, height: 630, alt: title }

export const metadata: Metadata = {
  title: { default: title, template: '%s | ' + brand },
  description,
  // Pages hosts the indexed homepage. EduNote previews and their sample content stay out of search.
  robots: { index: false, follow: false, noarchive: true },
  icons: { icon: '/teacher/season/icon.png' },
  openGraph: {
    title, description, locale: 'ko_KR', type: 'website', siteName: brand,
    url: site, images: [image],
  },
  twitter: { card: 'summary_large_image', title, description, images: [image] },
}

export default function TeacherLayout({ children }: { children: React.ReactNode }) {
  return children
}
