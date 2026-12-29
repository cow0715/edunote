'use client'
import { ActionControl, NativePanel } from '@/components/ui/interaction'

import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { useRouter } from 'next/navigation'
import { LearningNavigation, LearningLink as Link } from '@/components/course/learning-link'
import {AnswerComparison} from './commentary-answer'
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
  const walkthrough = useContext(LearningNavigation)
  if (walkthrough) return {overlay: true, close: walkthrough.close}
  return {overlay, close: () => overlay ? router.back() : router.replace(fallback)}
}

export function CoursePractice({questions, fallback, examId, track}:{questions:ReviewQuestion[];fallback:string;examId?:string;track?:boolean}) {
  const {close} = useCloseStudy(fallback)
  return <ReadingReview onPractice={examId||track ? async(q,pick)=>{
    const id=examId??q.examId
    if(!id)return false
    const {savePractice}=await import('@/app/course/save-practice')
    return savePractice(id,q.number,pick)
  } : undefined} questions={questions} token="" onClose={close} onGoWrongNote={close} questionBackLabel="복습 마치기"/>
}

export function CourseExplanation({title, question, points, askHref}: {
  askHref?:string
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
  const paper = useRef<HTMLDetailsElement>(null)
  const openPaper = () => {
    if (!paper.current) return
    paper.current.open = true
    paper.current.scrollIntoView({block:'start'})
    paper.current.querySelector('summary')?.focus({preventScroll:true})
  }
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
  return <NativePanel aria-label="문항 해설" ref={dialog} onCancel={event => { event.preventDefault(); if (event.target === event.currentTarget) close() }}
    className="learner-app fixed inset-0 m-auto h-[100dvh] max-h-[100dvh] w-full max-w-[540px] flex-col overflow-hidden border-0 bg-[var(--share-canvas)] p-0 text-[var(--share-ink)] backdrop:bg-[var(--share-canvas)] open:flex">
    <div className="flex min-h-14 shrink-0 items-center justify-between gap-2 border-b border-[var(--share-line)] px-4 pt-[env(safe-area-inset-top)]">
      <ActionControl type="button" onClick={close} className={`${PRESS} -ml-1 inline-flex min-h-11 shrink-0 items-center text-sm font-bold`}>
        <ChevronLeft size={18} aria-hidden="true"/>{overlay ? '돌아가기' : '내 수업'}
      </ActionControl>
      <span className="truncate text-[13px] text-[var(--share-body2)]">{title}</span>
      {askHref&&<Link prefetch={false} href={askHref} className="inline-flex min-h-11 shrink-0 items-center text-sm font-bold text-[var(--share-blue-deep)] active:opacity-60">이 문제 질문하기</Link>}
    </div>
    <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain rounded-t-[24px] bg-[var(--share-card)] px-5 py-6">
      <div className="mb-5">
      <h1 className="text-[20px] font-extrabold">{question.number}번 · {question.typeName}</h1>
      <AnswerComparison mine={question.mine} correct={question.correct} points={points} marker={value=>question.markers?.[value-1] ?? String(value)}/>
      </div>
      <h2 className="mb-2 text-[18px] font-bold">풀이 해설</h2>
      {question.commentary}
      {!question.commentaryContainsPaper&&question.paper&&<details ref={paper} className="mt-6 border-t border-[var(--share-line)] pt-3">
        <summary className="min-h-11 cursor-pointer text-[15px] font-extrabold">문제 원문</summary>
        {question.paper}
      </details>}
    </div>
    <div className="flex shrink-0 gap-2 border-t border-[var(--share-line)] px-4 pt-3 pb-[max(12px,env(safe-area-inset-bottom))]">
      {!question.commentaryContainsPaper&&question.paper&&<ActionControl treatment="surface" type="button" onClick={openPaper}
        className={`${PRESS} min-h-12 rounded-[14px] bg-[var(--share-box)] px-4 text-[14px] font-bold`}>문제 보기</ActionControl>}
      <ActionControl treatment="surface" type="button" onClick={startPractice}
        className={`${PRESS} min-h-12 flex-1 rounded-[14px] bg-[var(--share-blue-solid)] px-2 text-[15px] font-bold text-[var(--share-on-solid)]`}>이 문제 연습하기</ActionControl>
    </div>
    {practice && <ReadingReview questions={[question]} token="" onClose={endPractice}
      onGoWrongNote={endPractice} questionBackLabel="해설로 돌아가기"/>}
  </NativePanel>
}
