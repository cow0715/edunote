import {CircleCheck, CircleX, Clock3, FileCheck2, FilePenLine, FilePlus2, History, RefreshCw, TriangleAlert} from 'lucide-react'
import {states,type Review,type ReviewKey} from '@/lib/talk-review'
import {awaitingApplication,isCourseMessage} from '@/lib/talk-application'
import {isOperational} from '@/lib/operational-talk'

const neutral='bg-muted text-muted-foreground'
const blue='bg-[var(--share-blue-bg)] text-[var(--share-blue-deep)]'
const red='bg-[var(--share-red-bg)] text-[var(--share-red-deep)]'
const badges={
  APPROVED:{icon:CircleCheck,tone:'bg-emerald-50 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200'},
  INSPECTING:{icon:Clock3,tone:'bg-amber-50 text-amber-800 dark:bg-amber-950 dark:text-amber-200'},
  REJECTED:{icon:CircleX,tone:red},
  creating:{icon:TriangleAlert,tone:red},
  PENDING:{icon:FileCheck2,tone:blue},
  applying:{icon:RefreshCw,tone:blue},
  '초안':{icon:FilePenLine,tone:neutral},
  '초안 저장됨':{icon:FilePenLine,tone:neutral},
  '작성 전':{icon:FilePlus2,tone:neutral},
  '기존 발송본':{icon:History,tone:neutral},
}
type Props={id:ReviewKey;review?:Review;empty?:'작성 전'|'초안 저장됨'|'기존 발송본'|'초안'}

// Review concerns the latest submission. Delivery may still use an earlier version.
export function ReviewStatus({id,review,empty='초안'}:Props){
  const waiting=(isOperational(id)||isCourseMessage(id))&&awaitingApplication(id,review)
  const status=waiting?'applying':review?.latest.status??empty
  const {icon:Icon,tone}=badges[status]
  const text=waiting?'적용 확인 중':review?states[review.latest.status]:empty
  return <span data-review-status={status} className={'inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-[13px] font-semibold leading-5 '+tone}>
    <Icon aria-hidden="true" className="size-4 shrink-0" strokeWidth={2.3}/>{text}
  </span>
}
