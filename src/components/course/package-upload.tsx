'use client'

import { usePanelRefresh } from './course-panel'
import { useState, type ChangeEvent } from 'react'
import { useRouter } from 'next/navigation'
import { FileUpload } from '@/components/ui/file-upload'
import { toast } from '@/components/ui/feedback'
import { Button } from '@/components/ui/button'
import { FolderOpen,LoaderCircle } from 'lucide-react'
import { inspectExam } from '@/lib/exam-upload'
import { useSettingsEditState } from '@/components/grade/settings-edit-state'

export function PackageUpload({classId, weekId}: {classId:string; weekId:string}) {
  const refresh=usePanelRefresh()
  const router=useRouter()
  const [preview,setPreview]=useState<Awaited<ReturnType<typeof inspectExam>>>()
  const [message,setMessage]=useState('')
  const [busy,setBusy]=useState('')
  useSettingsEditState('exam-import',!!preview,!!busy)
  async function choose(event:ChangeEvent<HTMLInputElement>){
    const files=Array.from(event.target.files??[])
    if(!files.length||busy)return
    event.target.value=''
    setMessage('')
    setPreview(undefined)
    setBusy('시험 정보 확인 중…')
    try {setPreview(await inspectExam(files))}
    catch(e){setMessage(e instanceof Error&&!(e instanceof SyntaxError)?e.message:'파일을 읽지 못했어요. 원본 ZIP을 다시 선택하세요.')}
    finally{setBusy('')}
  }
  async function upload(){
    if(!preview||busy)return
    setMessage('')
    setBusy('모의고사 등록 중…')
    try{
      const response=await fetch('/api/course/packages/'+classId+'/'+weekId,{method:'POST',body:preview.body})
      const result=await response.json()
      if(!response.ok)throw Error(result.error||'등록에 실패했어요.')
      toast.success(result.message)
      setMessage(result.message)
      setPreview(undefined)
      if(refresh)refresh()
      else router.refresh()
    }catch(e){setMessage(e instanceof Error?e.message:'등록 상태를 새로고침해 확인해 주세요.')}
    finally{setBusy('')}
  }
  return <div className="grid min-w-0 gap-3 pb-4" aria-busy={!!busy}>
    {!preview?<><FileUpload label="모의고사 파일 선택" description="제작 ZIP 그대로 또는 data.json · 한 회차씩" accept=".zip,.json" disabled={!!busy} onChange={choose}/>
      <div className="flex flex-wrap items-center justify-between gap-x-2 text-sm">
        <span className="text-muted-foreground">정답·배점·유형·해설을 함께 읽어요.</span>
        <label className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-xl px-2 font-semibold text-primary focus-within:ring-2">
          <FolderOpen className="size-4"/>회차 폴더 선택<input className="sr-only" type="file" {...{webkitdirectory:''}} onChange={choose} disabled={!!busy}/>
        </label>
      </div></>:<div className="grid min-w-0 gap-3 rounded-2xl border p-4">
      <h3 className="break-words text-base font-bold">{preview.title}</h3>
      <p>{preview.count===12?'하프':'풀'} · {preview.count}문항 · 총 {preview.points}점</p>
      <p className="text-sm text-muted-foreground">정답·해설 {preview.count}개 확인 · 유형 {preview.types}개{preview.figures>0&&' · 도표 '+preview.figures+'개'}</p>
      {preview.warnings.map((w,i)=><p key={i} className="break-words text-sm">{w}</p>)}
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" disabled={!!busy} className="min-h-11" onClick={()=>{setPreview(undefined);setMessage('')}}>다시 선택</Button>
        <Button type="button" disabled={!!busy} className="min-h-11 flex-1" onClick={upload}>이 주차에 등록</Button>
      </div>
    </div>}
    {busy&&<p role="status" className="flex items-center gap-2"><LoaderCircle className="size-4 motion-safe:animate-spin"/>{busy}</p>}
    {message&&<p role="status" className="break-words text-sm font-medium">{message}</p>}
  </div>
}
