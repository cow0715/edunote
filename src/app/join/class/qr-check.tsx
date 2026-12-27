'use client'

import { useEffect, useRef, useState } from 'react'
import { CircleCheck,Info,LoaderCircle } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { AttendanceLogin } from '@/components/course/kakao-button'
import { checkIn } from './actions'

export function QrCheck({qr}:{qr:string}){
  const [result,setResult]=useState<{message:string;time?:string;retry?:boolean;login?:string}>()
  const started=useRef('')
  useEffect(()=>{
    // A link preview or a Next.js prefetch must never record an arrival.
    function scan(){
      if(document.visibilityState!=='visible'||started.current===qr)return
      started.current=qr
      checkIn(qr).then(result=>{if(started.current===qr)setResult(result)})
        .catch(()=>{if(started.current===qr)setResult({message:'출석 기록을 확인하지 못했어요.',retry:true})})
    }
    scan()
    document.addEventListener('visibilitychange',scan)
    return ()=>document.removeEventListener('visibilitychange',scan)
  },[qr])
  return <div role="status" className="grid justify-items-start gap-3 pb-3">
    {!result?<LoaderCircle aria-hidden className="size-8 motion-safe:animate-spin"/>:
      result.time?<CircleCheck aria-hidden className="size-10 text-[var(--share-blue-deep)]"/>:<Info aria-hidden className="size-8 text-muted-foreground"/>}
    <p className="text-lg font-bold">{result?.message??'출석을 확인하고 있어요…'}</p>
    {result?.time&&<p className="text-sm text-muted-foreground">등원 시각 <b className="ml-1 text-lg tabular-nums text-foreground">{result.time}</b></p>}
    {result?.login&&<AttendanceLogin href={result.login}/>}
    {result?.retry&&<Button variant="outline" className="min-h-12" onClick={()=>location.reload()}>다시 확인</Button>}
  </div>
}
