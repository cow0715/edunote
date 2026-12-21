import type { Metadata, Viewport } from 'next'
import { Guide } from './guide'

export const metadata: Metadata = {
  title: '에듀노트 체험 | 추지혜영어',
  description: '모의고사 오답을 다시 풀고 학부모 리포트에서 한 주의 학습 기록을 확인해 보세요.',
}

export const viewport: Viewport = { viewportFit: 'cover' }

// The guide has no account, token or report input, even for a signed-in visitor.
export default function GuidePage() {
  return <Guide />
}
