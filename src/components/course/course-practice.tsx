'use client'

import { useRouter } from 'next/navigation'
import { ReadingReview, type ReviewQuestion } from '@/app/share/[token]/reading-review'

export function CoursePractice({questions, fallback}:{questions:ReviewQuestion[];fallback:string}) {
  const router = useRouter()
  function close() {
    if (document.referrer && new URL(document.referrer).origin === window.location.origin) router.back()
    else router.replace(fallback)
  }
  return <ReadingReview questions={questions} token="" onClose={close} onGoWrongNote={close} questionBackLabel="복습 마치기"/>
}
