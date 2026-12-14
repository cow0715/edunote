import type { Metadata } from 'next'
import { Suspense } from 'react'
import { Questions } from './questions'

export const metadata: Metadata = {
  title: '학습 Q&A | 추지혜 영어',
  description: '수능 영어 공부와 수업에 관한 질문을 남기고 답변을 확인하세요.',
  robots: { index: false, follow: false },
}

export default function AskPage() {
  return <Suspense fallback={<p role="status" className="p-8">질문 게시판을 여는 중입니다.</p>}>
    <Questions />
  </Suspense>
}
