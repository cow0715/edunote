import { ChoiceInput } from '@/components/ui/interaction'
import type { ReactNode, ComponentProps } from 'react'
import { ChevronLeft } from 'lucide-react'
import { LearningLink as Link } from './learning-link'
import { ActionForm } from './action-form'

export function TaskScreen({title,week,kind,children,omrSize}:{title:string;week:number;kind:string;children:ReactNode;omrSize?:number}) {
  const tabletWidth=omrSize===45?'md:max-w-[1040px]':omrSize===12?'md:max-w-[800px]':'md:max-w-[720px]'
  return <main className={`learner-app mx-auto min-h-dvh w-full max-w-[430px] bg-background px-4 pb-[max(24px,env(safe-area-inset-bottom))] pt-[max(8px,env(safe-area-inset-top))] text-foreground md:px-6 ${tabletWidth}`}>
    <Link prefetch={false} href="/course" className="mb-4 [@media(max-height:680px)]:mb-0 inline-flex min-h-11 items-center gap-1 text-sm font-semibold"><ChevronLeft size={18}/>홈으로</Link>
    <header className="mb-5 flex flex-col-reverse gap-1 px-1 [@media(max-height:680px)]:mb-3"><p className="text-sm font-bold text-muted-foreground [overflow-wrap:anywhere]">{title.startsWith(week+'주차')?title:week+'주차 · '+title}</p>
      <h1 className="mt-1 text-2xl font-extrabold tracking-tight">{kind}</h1></header>
    <div className="learner-task">{children}</div>
  </main>
}

export function MockRetryFields({ classId, weekId, exam, revision, left, items, paperFor, submitAction }: {
  classId: string; weekId: string; exam: string; revision: number
  left: number[]; items: { type: string }[]
  paperFor: (seat: number) => ReactNode
  submitAction?: ComponentProps<typeof ActionForm>['submitAction']
}) {
  return <>
      <p role="status" className="mb-4 rounded-2xl bg-secondary p-4 text-sm font-semibold">남은 오답 {left.length}개 · 최초 성적은 그대로 유지돼요.</p>
      <ActionForm key={revision} submitAction={submitAction}
        fields={{op:submitAction ? 'guideRetry' : 'mockRetry',classId,weekId,exam,revision:String(revision)}} label="복습 결과 확인">
        {left.map(n=><fieldset key={n} className="min-w-0 rounded-2xl border bg-card px-2 py-4 min-[360px]:px-4 md:rounded-[20px] md:p-5">
          <legend className="px-1 text-sm font-bold">{n}번 · {items[n-1].type}</legend>
          {paperFor(n) ?? <p className="text-sm">종이 시험지의 {n}번 문제를 보고 답을 선택하세요.</p>}
          <div className="mt-2 grid grid-cols-5 gap-1 md:mt-4 md:gap-3">{[1,2,3,4,5].map(value=><label key={value} className="grid min-h-11 md:min-h-12 cursor-pointer place-items-center rounded-xl bg-secondary text-lg has-[:checked]:bg-primary has-[:checked]:text-primary-foreground focus-within:ring-2">
            <ChoiceInput type="radio" className="sr-only" name={'pick'+n} value={value} required aria-label={n+'번 답 '+value}/>{'①②③④⑤'[value-1]}
          </label>)}</div>
        </fieldset>)}
      </ActionForm>
  </>
}
