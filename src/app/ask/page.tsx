import type { Metadata } from 'next'
import { Suspense } from 'react'
import { connection } from 'next/server'
import { askPrivacy } from '@/app/api/homepage/privacy'
import { Questions } from './questions'

export const metadata: Metadata = {
  title: '질문과 답변 | 추지혜 영어',
  description: '추지혜 영어 수업과 교재, 수능 영어 공부에 관한 질문과 답변.',
  robots: { index: false, follow: false },
}

export default async function AskPage() {
  await connection()
  return <Suspense fallback={<p role="status" className="p-8">불러오는 중…</p>}>
    <Questions privacy={askPrivacy()} />
  </Suspense>
}
