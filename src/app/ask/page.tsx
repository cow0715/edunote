import type { Metadata } from 'next'
import { renderAsk } from './render'

export const metadata: Metadata = {
  title: 'Q&A | 추지혜 영어',
  description: '추지혜 영어 수업과 교재, 수능 영어 공부에 관한 질문과 답변.',
  openGraph: { siteName: '추지혜 영어' },
  robots: { index: false, follow: false },
}

export default function AskPage() {
  return renderAsk()
}
