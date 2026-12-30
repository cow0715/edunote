'use client'
import { ActionControl } from '@/components/ui/interaction'

import { useEffect, useRef, useState } from 'react'
import { CircleCheck,Info,LoaderCircle } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { AttendanceLogin } from '@/components/course/kakao-button'
import { checkIn, chooseFromReceipt } from './actions'

type ScanProps = {qr:string; initial?:Awaited<ReturnType<typeof checkIn>>}
export function QrCheck({qr,initial}:ScanProps){
  return <Scan key={qr} qr={qr} initial={initial}/>
}

function Scan({qr,initial}:ScanProps){
  const [saving,setSaving]=useState(false)
  async function choose(target:string){
    if(saving)return
    setSaving(true)
    try {setResult(initial ? await chooseFromReceipt(qr,target) : await checkIn(qr,target))}
    catch {setResult({message:'출석 기록을 확인하지 못했어요.',retry:true})}
    finally {setSaving(false)}
  }
  const [result,setResult]=useState(initial)
  const started=useRef('')
  useEffect(()=>{
    if(initial)return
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
  },[qr,initial])
  return <div role="status" className="grid w-full justify-items-start gap-3 pb-3">
    {!result?<LoaderCircle aria-hidden className="size-8 motion-safe:animate-spin"/>:
      result.time?<CircleCheck aria-hidden className="size-10 text-[var(--share-blue-deep)]"/>:<Info aria-hidden className="size-8 text-muted-foreground"/>}
    <p className="text-lg font-bold">{result?.message??'출석을 확인하고 있어요…'}</p>
    {result?.choices?.map(option=><ActionControl treatment="surface" key={option.id} type="button" disabled={saving}
      className="flex min-h-14 w-full flex-wrap items-center justify-between gap-2 rounded-2xl bg-[var(--share-blue-bg)] px-4 py-3 font-bold text-[var(--share-blue-deep)] disabled:opacity-60"
      onClick={()=>void choose(option.id)}>
      {option.label}<span className="text-sm tabular-nums">{option.time}</span>
    </ActionControl>)}
    {saving&&<span>출석을 저장하고 있어요…</span>}
    {result?.time&&<p className="text-sm text-muted-foreground">등원 시각 <b className="ml-1 text-lg tabular-nums text-foreground">{result.time}</b></p>}
    {result?.login&&<AttendanceLogin href={result.login}/>}
    {result?.retry&&<Button variant="outline" className="min-h-12" onClick={()=>location.reload()}>다시 확인</Button>}
  </div>
}
