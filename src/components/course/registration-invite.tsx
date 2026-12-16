'use client'

import {useState,useTransition} from 'react'
import {useQuery} from '@tanstack/react-query'
import {toast} from 'sonner'
import {Dialog,DialogContent,DialogTitle,DialogDescription} from '@/components/ui/dialog'
import {Button} from '@/components/ui/button'
import {Input} from '@/components/ui/input'
import {inviteContacts,type InviteContact,type Member} from '@/lib/notice-center'
import {InvitePreview,type Invitation} from './invite-preview'
import {studentAccounts,issueStudentLink,guardianInvitePath} from './notice-actions'

export function familyContacts(m:Member){
  return [...inviteContacts([m],'student'),...inviteContacts([m],'parent')]
}

function recipientKey(group:string,m:Member,role:string){
  return [group==='all'?m.classIds[0]:group,m.id,role].join(':')
}

type Props={
  members:Member[]
  classId:string
  assistant?:boolean
  invitation?:Invitation
  close:()=>void
  fresh?:boolean
  loading?:boolean
  retry?:()=>void
}

export function InviteDrawer({members,classId,assistant=false,invitation,close,fresh,loading,retry}:Props){
  const [excluded,setExcluded]=useState<string[]>([])
  const [manual,setManual]=useState(false)
  const [busy,start]=useTransition()
  const [copy,setCopy]=useState<{key:string;url:string}>()
  const rows=members.flatMap(m=>familyContacts(m).map(r=>({r,key:recipientKey(classId,m,r.role)})))
  const single=members.length===1
  const [previewKey,setPreviewKey]=useState('')
  const recipients=rows.filter(row=>!excluded.includes(row.key))
  const studentCount=recipients.filter(({r})=>r.role==='student').length
  const example=recipients.find(row=>row.key===previewKey)??recipients[0]
  function copyLink(r:InviteContact,key:string){
    start(async()=>{
      let url=copy?.key===key?copy.url:''
      try{
        if(!url){
          const path=r.role==='student'?'/api/auth/course/login?invite='+await issueStudentLink(classId,r.id):await guardianInvitePath(classId,r.id,r.role)
          url=location.origin+path
          setCopy({key,url})
        }
      }catch{toast.error('링크를 만들지 못했어요. 가입 상태를 확인하세요.');return}
      try{await navigator.clipboard.writeText(url);toast.success('링크를 복사했어요.')}
      catch{toast.error('주소를 직접 선택해 복사하세요.')}
    })
  }
  const families=members.map(m=><fieldset key={m.id} className="min-w-0 space-y-2">
            <legend className="mb-2 font-semibold">{m.name}</legend>
            {rows.filter(row=>row.r.id===m.id).map(({key,r})=>{
              return <label key={key} className="flex min-h-12 cursor-pointer flex-wrap items-center gap-2 rounded-xl border px-3 py-2 has-checked:border-primary/50 has-checked:bg-primary/5 has-disabled:cursor-default">
                <input type="checkbox" className="size-5 accent-primary" disabled={busy} checked={!excluded.includes(key)}
                  onChange={e=>setExcluded(e.target.checked?excluded.filter(v=>v!==key):[...excluded,key])}/>
                {r.label}<span className="ml-auto tabular-nums text-muted-foreground">{r.phone}</span>
              </label>
            })}
            {!m.classIds.length?<p>수강 반 배정과 수강 시작일을 확인하세요.</p>:single&&<>
              {m.status!=='미가입'&&<p className="text-muted-foreground">학생 · {m.status==='연결 완료'?'가입 완료':m.status}</p>}
              {!m.guardians.length&&<p className="text-muted-foreground">보호자 연락처가 없습니다.</p>}
              {m.guardians.filter(g=>g.linked).map(g=><p key={g.role} className="text-muted-foreground">{g.label} · 가입 완료</p>)}
            </>}
          </fieldset>)
  return <Dialog open onOpenChange={v=>{if(!v&&!busy)close()}}>
    <DialogContent className="left-auto right-0 top-0 h-dvh max-w-full translate-x-0 translate-y-0 grid-rows-[auto_minmax(0,1fr)_auto] gap-0 rounded-none border-y-0 border-r-0 p-0 sm:max-w-[480px] [&_[data-slot=dialog-close]]:size-11 [&_[data-slot=dialog-close]]:grid [&_[data-slot=dialog-close]]:place-items-center [&_button]:min-h-11">
      <header className="space-y-1 border-b p-5 pr-16">
        <DialogTitle>{fresh?'학생 등록 완료 · 가입 안내':'카카오 가입 안내'}</DialogTitle>
        <DialogDescription>{fresh?'지금 닫아도 학생 등록은 유지돼요.':'학생은 ‘내 수업’, 보호자는 ‘학부모 리포트’로 연결돼요.'}</DialogDescription>
      </header>
      <div className="min-w-0 space-y-4 overflow-y-auto overscroll-contain p-5 text-sm">
        {retry?<Button onClick={retry}>연락처 다시 확인</Button>:loading?<p role="status">가입 상태 확인 중…</p>:<>
          {!assistant&&single&&!!rows.length&&<div role="group" aria-label="가입 안내 방법" className="grid grid-cols-2 gap-1 rounded-xl bg-muted p-1">
            {['알림톡 미리보기','가입 링크 복사'].map((label,i)=><button key={label} type="button" disabled={busy} aria-pressed={manual===(i===1)}
              className={'rounded-lg text-sm font-medium '+(manual===(i===1)?'bg-background text-foreground':'text-muted-foreground')} onClick={()=>setManual(i===1)}>{label}</button>)}
          </div>}
          {manual&&single?<div className="space-y-3">
            <p className="font-semibold">{members[0].name} · 가입 링크</p>
            <p className="leading-6 text-muted-foreground">복사한 링크는 해당 학생이나 보호자에게 직접 전달하세요. 문자는 발송되지 않아요.</p>
            {rows.map(({r,key})=><div key={key} className="grid gap-2 rounded-xl border p-3">
              <p className="flex flex-wrap justify-between gap-1"><b>{r.label}</b><span className="tabular-nums text-muted-foreground">{r.phone}</span></p>
              {r.role==='student'&&<p className="text-xs leading-5 text-muted-foreground">새 링크를 만들면 이전 링크는 만료돼요. 새 링크는 24시간 동안 사용할 수 있어요.</p>}
              <Button variant="secondary" disabled={busy} onClick={()=>copyLink(r,key)}>{r.role==='student'&&copy?.key!==key?'학생 링크 발급·복사':r.label+' 링크 복사'}</Button>
              {copy?.key===key&&<Input aria-label={r.label+' 가입 주소'} readOnly value={copy.url} onFocus={e=>e.target.select()}/>}
            </div>)}
          </div>:<>
          <p className="font-semibold">{rows.length?'받는 사람':'가입 안내가 필요한 사람이 없어요.'}</p>
          {!single&&rows.length>1&&<div className="flex flex-wrap gap-2">
            {(['전체','학생만','보호자만'] as const).map(label=><Button key={label} aria-pressed={label==='전체'?recipients.length===rows.length:recipients.length>0&&recipients.length===rows.filter(({r})=>(r.role==='student')===(label==='학생만')).length&&(label==='학생만'?studentCount===recipients.length:studentCount===0)} className="flex-1 aria-pressed:bg-foreground aria-pressed:text-background" variant="secondary" size="sm" disabled={busy||!rows.some(({r})=>label==='전체'||(r.role==='student')===(label==='학생만'))}
              onClick={()=>setExcluded(rows.filter(({r})=>label==='학생만'?r.role!=='student':label==='보호자만'?r.role==='student':false).map(r=>r.key))}>{label}</Button>)}
          </div>}
          {members.length>2?<details><summary className="cursor-pointer py-3 font-medium">개별 선택 변경 · {members.length}명</summary>{families}</details>:families}
          {example?<div className="border-t pt-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <b>카카오톡 수신 예시</b>
              {recipients.length>1?<select aria-label="미리 볼 사람" className="h-11 min-w-0 max-w-full rounded-xl border bg-background px-3" value={example.key} onChange={e=>setPreviewKey(e.target.value)}>
                {recipients.map(({key,r})=><option key={key} value={key}>{r.name} · {r.label}</option>)}
              </select>:<span>{example.r.name} · {example.r.label}</span>}
            </div>
            <InvitePreview name={example.r.name} parent={example.r.role!=='student'} invitation={invitation}/>
          </div>:!!rows.length&&<p>받는 사람을 선택하면 알림톡 예시가 보여요.</p>}
          {!members.length&&<p>학생 정보를 찾을 수 없어요.</p>}
          </>}
        </>}
      </div>
      <footer className="flex flex-wrap gap-2 border-t p-4">
        {(!manual||!single)&&!!rows.length&&<p role="status" className="w-full text-xs leading-5 text-muted-foreground">카카오 승인 전이라 아직 보낼 수 없어요.</p>}
        {!single&&!!members.length&&<p role="status"  className="w-full text-center text-sm tabular-nums">학생 {studentCount}건 · 보호자 {recipients.length-studentCount}건</p>}
        <Button className="flex-1 px-2" variant="secondary" disabled={busy} onClick={close}>{fresh?'나중에':'닫기'}</Button>
        {(!manual||!single)&&!!rows.length&&<Button className="flex-[2] px-2" disabled>{recipients.length?recipients.length+'건 알림톡 보내기':'받는 사람을 선택하세요'}</Button>}
      </footer>
    </DialogContent>
  </Dialog>
}

export function RegistrationInvite({id,close,existing=false}:{id:string;existing?:boolean;close:()=>void}){
  const {data,isError,refetch}=useQuery({queryKey:['students','new-invite',id],queryFn:()=>studentAccounts(),gcTime:0})
  return <InviteDrawer classId="all" fresh={!existing} members={data?.students.filter(m=>m.id===id)??[]}
    invitation={data?.invitation} loading={!data} retry={isError?()=>void refetch():undefined} close={close}/>
}

export function AssistantInvite({member,classId,invitation}:{member:Member;classId:string;invitation:Invitation}){
  const [open,setOpen]=useState(false)
  if(!familyContacts(member).length)return null
  return <>
    <Button variant="secondary" className="my-3 min-h-11" onClick={()=>setOpen(true)}>가입 안내</Button>
    {open&&<InviteDrawer assistant classId={classId} members={[member]} invitation={invitation} close={()=>setOpen(false)}/>}
  </>
}
