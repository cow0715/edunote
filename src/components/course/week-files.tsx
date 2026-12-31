'use client'
import { AlertMessage } from '@/components/ui/interaction'
import { Input as FieldInput } from '@/components/ui/input'
import {useState} from 'react'
import {useQuery} from '@tanstack/react-query'
import {useSettingsEditState} from '@/components/grade/settings-edit-state'
import {FileText,Upload} from 'lucide-react'
import {Button} from '@/components/ui/button'
export function WeekFiles({classId,weekId,exam=false}:{classId:string;weekId:string;exam?:boolean}){
 const url='/api/course/papers/'+classId+'/'+weekId
 const [busy,setBusy]=useState(false)
 const [message,setMessage]=useState('')
 const [sharing,setSharing]=useState('')
 const [title,setTitle]=useState('')
 useSettingsEditState(exam?'exam-paper':'material-file',!!sharing,busy)
 const titles:Record<string,string>={paper:'모의고사 문제지',guide:'모의고사 해설지',material:'수업 자료'}
 const files=useQuery<{key:string;date:string;title?:string}[]>({queryKey:['week-pdf',weekId],queryFn:async()=>{
  const r=await fetch(url)
  if(!r.ok)throw Error('조회 실패')
  return r.json()
 }})
 async function send(method:string,data:Record<string,string>){
  const r=await fetch(url,{method,headers:{'Content-Type':'application/json'},body:JSON.stringify(data)})
  const json=await r.json()
  if(!r.ok)throw Error(json.error)
  return json
 }
 async function upload(file:File,kind:string){
  setBusy(true);setMessage('')
  try{
   if(file.size>52428800||await file.slice(0,5).text()!=='%PDF-')throw Error('50MB 이하의 PDF를 선택해 주세요.')
   const token=await send('POST',{name:file.name,kind})
   const form=new FormData()
   form.set('cacheControl','3600');form.set('',file)
   const put=await fetch(token.url,{method:'PUT',body:form})
   if(!put.ok)throw Error('PDF 업로드 실패')
   await files.refetch();setMessage('비공개로 저장했습니다.')
  }catch(e){setMessage(e instanceof Error?e.message:'저장 실패')}finally{setBusy(false)}
 }
 const filesHere=files.data?.filter(f=>{
  const type=f.key.split('-')[0]
  return exam ? type==='paper'||type==='guide' : type==='material'
 })
 return <section className="grid min-w-0 gap-3">
   <div>
     {!exam&&<h2 className="text-[15px] font-bold">학생용 수업 자료</h2>}
     <p className="mt-1 text-[13px] text-muted-foreground">{exam?'학생에게 보여줄 PDF만 첨부하세요. 자동채점에는 위의 모의고사 등록이 필요해요.':'이번 주 수강생 전체에게 공유할 자료입니다.'}</p>
   </div>
   <div className="flex flex-wrap items-center gap-2">
     {(exam?['paper','guide']:['material']).map(kind=>
       <label key={kind} className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border bg-background px-3 text-sm font-semibold hover:bg-muted focus-within:ring-2">
         <Upload aria-hidden className="size-4"/>
         {kind==='paper'?'문제지 첨부':kind==='guide'?'해설지 첨부':'수업 자료 첨부'}
         <input className="sr-only" type="file" accept=".pdf,application/pdf" disabled={busy||!!sharing} onChange={event=>{
           const file=event.target.files?.[0]
           if(file)void upload(file,kind)
           event.target.value=''
         }}/>
       </label>)}
     <span className="text-xs text-muted-foreground">PDF · 최대 50MB · 비공개로 저장</span>
   </div>
   {files.isPending&&<p role="status">PDF 확인 중…</p>}
   {files.isError&&<AlertMessage as="div">PDF 목록을 불러올 수 없습니다. <Button variant="outline" className="min-h-11" onClick={()=>void files.refetch()} disabled={files.isFetching}>다시 시도</Button></AlertMessage>}
   {filesHere?.map(f=>{
     const label=titles[f.key.split('-')[0]]
     return <div key={f.key} className="border-t pt-2">
       <div className="flex flex-wrap items-center justify-between gap-2">
         <a className="inline-flex min-h-11 min-w-0 items-center gap-2 font-medium hover:underline [overflow-wrap:anywhere]" href={url+'?file='+f.key}>
           <FileText aria-hidden className="size-4 shrink-0"/>{f.title||label} · {new Date(f.date).toLocaleDateString('ko-KR')}
         </a>
         {f.title?<span className="text-sm">학생 공개 중</span>:<div className="flex items-center gap-3">
           <span className="text-xs text-muted-foreground">비공개</span>
           {!sharing&&<Button size="sm" variant="outline" className="min-h-11" disabled={busy} onClick={()=>{setSharing(f.key);setTitle(label);setMessage('')}}>학생에게 공개</Button>}
         </div>}
       </div>
       {sharing===f.key&&<form className="grid gap-3 rounded-panel bg-card p-4" onSubmit={async event=>{
         event.preventDefault()
         if(!title.trim()||busy)return
         setBusy(true)
         try{
           await send('PATCH',{key:f.key,title:title.trim()})
           await files.refetch()
           setMessage('이번 주 수강생에게 공개했습니다.')
           setSharing('')
         }catch{setMessage('공개하지 못했습니다. 다시 시도해 주세요.')}finally{setBusy(false)}
       }}>
         <label className="grid gap-1 text-sm">학생에게 표시할 제목<FieldInput required maxLength={150} disabled={busy} value={title} onChange={e=>setTitle(e.target.value)} className="min-h-11 w-full rounded-xl border bg-background px-3 text-base"/></label>
         <p className="text-sm">이번 주 수강생 전체가 이 파일을 볼 수 있습니다. 발송 설정에 따라 같은 분에 공개한 자료는 알림톡 한 건으로 안내합니다.{exam&&' 공개할 파일에 정답이 포함되어 있는지 먼저 확인하세요.'}</p>
         <div className="flex flex-wrap justify-end gap-2">
           <Button type="button" variant="ghost" className="min-h-11" disabled={busy} onClick={()=>{setSharing('');setMessage('')}}>취소</Button>
           <Button type="submit" variant="action" className="min-h-11" disabled={busy||!title.trim()}>반 전체에 공개</Button>
         </div>
       </form>}
     </div>
   })}
   {(busy||message)&&<p role="status" className="text-sm">{busy?'처리 중…':message}</p>}
 </section>
}
