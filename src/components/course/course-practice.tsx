'use client'

import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { useRouter } from 'next/navigation'
import { ChevronLeft } from 'lucide-react'
import { ReadingReview, type ReviewQuestion } from '@/app/share/[token]/reading-review'
import { PRESS } from '@/app/share/[token]/share-tokens'

// Only intercepted navigations have a guaranteed previous screen.
const Overlay = createContext(false)
export function StudyOverlay({children}: {children: ReactNode}) {
  return <Overlay.Provider value={true}>{children}</Overlay.Provider>
}

function useCloseStudy(fallback: string) {
  const router = useRouter()
  const overlay = useContext(Overlay)
  return {overlay, close: () => overlay ? router.back() : router.replace(fallback)}
}

export function CoursePractice({questions, fallback}:{questions:ReviewQuestion[];fallback:string}) {
  const {close} = useCloseStudy(fallback)
  return <ReadingReview questions={questions} token="" onClose={close} onGoWrongNote={close} questionBackLabel="복습 마치기"/>
}

export function CourseExplanation({title, question, points}: {
  title: string; question: ReviewQuestion; points: number
}) {
  const {close, overlay} = useCloseStudy('/course')
  const [practice, setPractice] = useState(false)
  // Back from a practice opened inside this dialog should reveal the same explanation.
  const startPractice = () => {
    if (location.pathname.startsWith('/course/review/')) {
      window.history.pushState({explanationPractice:true}, '', '#practice')
    }
    setPractice(true)
  }
  const endPractice = () => {
    if (location.hash === '#practice' && history.state?.explanationPractice) history.back()
    else setPractice(false)
  }
  const dialog = useRef<HTMLDialogElement>(null)
  const paper = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const element = dialog.current
    if (!element) return
    const previous = document.body.style.overflow
    const onPop = (event: PopStateEvent) => setPractice(!!event.state?.explanationPractice)
    window.addEventListener('popstate', onPop)
    element.showModal()
    document.body.style.overflow = 'hidden'
    return () => {
      window.removeEventListener('popstate', onPop)
      element.close()
      document.body.style.overflow = previous
    }
  }, [])
  return <dialog aria-label="문항 해설" ref={dialog} onCancel={event => { event.preventDefault(); if (event.target === event.currentTarget) close() }}
    className="fixed inset-0 m-auto h-[100dvh] max-h-[100dvh] w-full max-w-[540px] flex-col overflow-hidden border-0 bg-[var(--share-canvas)] p-0 text-[var(--share-ink)] backdrop:bg-[var(--share-canvas)] open:flex">
    <div className="flex min-h-14 shrink-0 items-center justify-between gap-2 border-b border-[var(--share-line)] px-4 pt-[env(safe-area-inset-top)]">
      <button type="button" onClick={close} className={`${PRESS} -ml-1 inline-flex min-h-11 shrink-0 items-center text-sm font-bold`}>
        <ChevronLeft size={18} aria-hidden="true"/>{overlay ? '돌아가기' : '내 수업'}
      </button>
      <span className="truncate text-[13px] text-[var(--share-body2)]">{title}</span>
    </div>
    <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-5">
      <h1 className="text-[20px] font-extrabold">{question.number}번 · {question.typeName}</h1>
      <div className="mb-5 mt-3 flex items-center gap-4 rounded-[14px] bg-[var(--share-card)] px-4 py-3 text-sm">
        <span>내 답 <b className="text-[var(--share-red-deep)]">{question.mine || '미응답'}</b></span>
        <span>정답 <b className="text-[var(--share-blue-deep)]">{question.correct}</b></span>
        <span className="ml-auto text-[var(--share-muted)]">{points}점</span>
      </div>
      {question.commentary}
      <div ref={paper} className="mt-6 border-t border-[var(--share-line)] pt-5">
        <h2 className="mb-3 text-[15px] font-extrabold">문제 원문</h2>
        {question.paper}
      </div>
    </div>
    <div className="flex shrink-0 gap-2 border-t border-[var(--share-line)] px-4 pt-3 pb-[max(12px,env(safe-area-inset-bottom))]">
      <button type="button" onClick={() => paper.current?.scrollIntoView({block:'start'})}
        className={`${PRESS} min-h-12 rounded-[14px] bg-[var(--share-box)] px-4 text-[14px] font-bold`}>문제 보기</button>
      <button type="button" onClick={startPractice}
        className={`${PRESS} min-h-12 flex-1 rounded-[14px] bg-[var(--share-blue-solid)] px-2 text-[15px] font-bold text-[var(--share-on-solid)]`}>이 문제 다시 풀기</button>
    </div>
    {practice && <ReadingReview questions={[question]} token="" onClose={endPractice}
      onGoWrongNote={endPractice} questionBackLabel="해설로 돌아가기"/>}
  </dialog>
}
