'use client'
import { ActionControl, AlertMessage, ChoiceInput } from '@/components/ui/interaction'
import { ViewStatus } from '@/components/ui/view-status'


import { useActionState, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { X, UserRoundCog } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'

import { Sheet, SheetClose, SheetContent, SheetTrigger, SheetTitle, SheetDescription } from '@/components/ui/sheet'
import { loadAssistantDirectory, manageAssistant } from './actions'
const panel="h-dvh w-full gap-0 overflow-hidden sm:max-w-lg"
function Close(){
  return <SheetClose aria-label="닫기" className="absolute right-3 top-3 grid size-11 place-items-center rounded-xl text-muted-foreground hover:bg-muted"><X size={20}/></SheetClose>
}

export function ClassAssistants({classId,name}:{classId:string;name:string}) {
  const [open,setOpen]=useState(false)
  return <Sheet open={open} onOpenChange={setOpen}>
    <SheetTrigger asChild>
      <Button variant="outline" size="sm" className="min-h-11"><UserRoundCog aria-hidden/>조교 관리</Button>
    </SheetTrigger>
    <SheetContent showCloseButton={false} className={panel}>
      <SheetTitle className="sr-only">{name} 조교 관리</SheetTitle>
      <SheetDescription className="sr-only">담당 조교 등록 및 권한 관리</SheetDescription>
      <Close/>
      {open&&<AssistantDirectory scope={classId}/>}
    </SheetContent>
  </Sheet>
}


export function AssistantDirectory({scope,initialClass}:{scope?:string;initialClass?:string}){
  const [editing,setEditing]=useState<string|null>(null)
  const {data,isError,refetch}=useQuery({queryKey:['assistant-email-directory',scope??'all'],queryFn:()=>loadAssistantDirectory(),gcTime:0})
  const [result,submit,pending]=useActionState(async(_: {ok:boolean;message:string;password?:string},form:FormData)=>{
    const response=await manageAssistant({ok:false,message:''},form)
    if(response.ok)await refetch()
    return response
  },{ok:false,message:''})
  const row=data?.rows.find(r=>r.auth_id===editing)
  const [show,setShow]=useState(false)
  if(!data&&isError)return <AlertMessage as="div" className="flex flex-wrap items-center gap-3 p-5 text-sm">
    조교 명단을 불러올 수 없어요.
    <Button variant="outline" onClick={()=>void refetch()}>다시 시도</Button>
  </AlertMessage>
  if(!data)return <ViewStatus loading role="status" className="p-5">조교 명단을 불러오는 중…</ViewStatus>
  return <section className={scope?"grid max-h-full content-start gap-5 overflow-y-auto p-5":"grid gap-5"}>
    {scope?<h2 className="text-xl font-bold">조교 관리</h2>:<h1 className="text-page font-bold">조교 관리</h1>}
    {editing===null?<><Button className="min-h-11 rounded-xl" disabled={!data.classes.length} onClick={()=>{setShow(false);setEditing('')}}>이메일 계정 발급</Button>
    {!data.classes.length&&<p>먼저 운영할 반을 등록해 주세요.</p>}
    {data.rows.map(r=><ActionControl treatment="row" key={r.auth_id} className="grid gap-1 rounded-[20px] border p-4 text-left hover:bg-muted" onClick={()=>{setShow(false);setEditing(r.auth_id)}}>
      <strong>{r.name} · 담당 반 수정</strong><span className="break-all text-sm">{r.email}</span>
      <span className="text-sm text-muted-foreground">{data.classes.filter(c=>r.class_ids.includes(c.id)).map(c=>c.name).join(', ')||'담당 반 없음'}</span>
    </ActionControl>)}</>:<>
    {show&&!pending&&<div role="status" className="grid gap-3 rounded-xl bg-muted p-4 text-sm">
      {result.message}{result.password&&<code className="select-all break-all text-base">{result.password}</code>}
    </div>}
    {!(show&&!pending&&result.ok)&&<form key={editing} action={submit} onSubmit={()=>setShow(true)} className="grid gap-4">
      {row?<><input type="hidden" name="id" value={row.auth_id}/><input type="hidden" name="revision" value={row.revision}/>
      <strong>{row.name} · {row.email}</strong></>:<>
      <label>조교 이름<Input className="min-h-11" name="name" required maxLength={40}/></label>
      <label>로그인 이메일<Input className="min-h-11" type="email" name="email" required maxLength={254}/></label>
      <p className="text-sm text-muted-foreground">발급 후 초기 비밀번호를 직접 전달해 주세요. 메일은 발송되지 않아요.</p></>}
      <fieldset><legend className="font-semibold">담당 반</legend>
      {data.classes.map(c=><label key={c.id} className="flex min-h-11 items-center gap-3"><ChoiceInput className="size-5" type="checkbox" name="classId" value={c.id} defaultChecked={row?row.class_ids.includes(c.id):c.id===(scope??initialClass)}/>{c.name}</label>)}
      {row&&<p className="text-sm text-muted-foreground">모두 해제하면 수업에 접근할 수 없어요.</p>}</fieldset>
      <Button disabled={pending} className="min-h-11 rounded-xl">{pending?'저장 중…':row?'담당 반 저장':'계정 발급'}</Button>
    </form>}
    <Button className="min-h-11" variant="outline" disabled={pending} onClick={()=>{setEditing(null);setShow(false)}}>목록으로</Button>
    </>}
  </section>
}
