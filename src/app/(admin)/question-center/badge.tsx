'use client'
import {useQuery} from '@tanstack/react-query'
import {useEffect} from 'react'
import {questionSummary} from './queries'

export function useSummary(){
  return useQuery({queryKey:['question-summary'],queryFn:()=>questionSummary(),refetchInterval:120000,refetchOnWindowFocus:true,staleTime:10000,retry:1})
}
export function QuestionBadge(){
  const {data,refetch}=useSummary()
  useEffect(()=>{
    const refresh=()=>void refetch({cancelRefetch:false})
    window.addEventListener('question-count-change',refresh)
    return ()=>window.removeEventListener('question-count-change',refresh)
  },[refetch])
  const count=(data?.course??0)+(data?.site??0)
  return count?<span aria-label={'미답변 '+count+'건'} className="ml-auto rounded-full bg-primary px-2 py-0.5 text-xs text-primary-foreground">{count}</span>:null
}
