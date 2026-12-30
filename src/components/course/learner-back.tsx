import { ChevronLeft } from 'lucide-react'
import { ActionControl } from '@/components/ui/interaction'
import { LearningLink } from './learning-link'

type Destination = {href:string;onBack?:never}|{href?:never;onBack:()=>void}

export function LearnerBack({label,href,onBack}:Destination & {label:string}){
  const style='inline-flex min-h-11 w-fit max-w-full items-center gap-1 self-start rounded-control px-1 text-sm font-semibold text-[var(--share-body2)] active:opacity-70'
  const content=<><ChevronLeft size={18} aria-hidden/>{label}</>
  return href!==undefined
    ? <LearningLink className={style} prefetch={false} href={href}>{content}</LearningLink>
    : <ActionControl type="button" className={style} onClick={onBack}>{content}</ActionControl>
}
