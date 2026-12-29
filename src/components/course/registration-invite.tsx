'use client'
import { ActionControl, AlertMessage, ChoiceInput } from '@/components/ui/interaction'
import { confirmAction } from '@/components/ui/confirm-action'
import { NativeSelect } from '@/components/ui/native-select'

import {directPortalEnabled} from '@/lib/direct-portal'

import {courseSmsEnabled} from '@/lib/course-channel-policy'
import {simulateInvites,type Scenario} from '@/lib/invite-simulation'
import {registrationUrl} from '@/lib/portal-urls'
import {useState,useTransition} from 'react'
import {useQuery} from '@tanstack/react-query'
import {toast} from '@/components/ui/feedback'
import {Dialog,DialogContent,DialogTitle,DialogDescription} from '@/components/ui/dialog'
import {Button} from '@/components/ui/button'
import {Input} from '@/components/ui/input'
import {inviteContacts,type InviteContact,type Member} from '@/lib/notice-center'
import {InvitePreview,type Invitation} from './invite-preview'
import {testSignupText,studentAccounts,issueStudentLink,guardianInvitePath} from './notice-actions'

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
  const [selection,updateSelection]=useState<string[] | null>(null)
  const [manual,updateManual]=useState(false)
  const [busy,start]=useTransition()
  const [copy,setCopy]=useState<{key:string;url:string}>()
  const rows=members.flatMap(m=>familyContacts(m).filter(r=>!assistant || r.role==='student').map(r=>({r,key:recipientKey(classId,m,r.role)})))
  const single=members.length===1
  const [previewKey,setPreviewKey]=useState('')
  const excluded=selection??(fresh?rows.filter(({r})=>r.role!=='student').map(row=>row.key):[])
  const recipients=rows.filter(row=>!excluded.includes(row.key))
  const demo=process.env.NODE_ENV==='development'&&!assistant&&process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/$/,'')==='https://otlyfjciikngdoazjusq.supabase.co'
  const [simulation,setSimulation]=useState<ReturnType<typeof simulateInvites>>([])
  const [testReady,setTestReady]=useState(false)
  const [issue,setIssue]=useState('')
  const id=members[0]?.id
  const roles=recipients.map(({r})=>r.role)
  const canSend=process.env.NODE_ENV==='production'&&single&&!manual&&!!roles.length
  const readiness=useQuery({
    queryKey:['signup-readiness',classId,id,roles],enabled:canSend,retry:false,gcTime:0,refetchInterval:60000,
    queryFn:async()=> (await import('./signup-alimtalk-actions')).courseSignupReadiness(classId,id,roles)
  })
  const eligibleRoles=readiness.data&&'eligibleRoles' in readiness.data ? readiness.data.eligibleRoles : null
  const sendRoles=Array.isArray(eligibleRoles) ? roles.filter(role=>eligibleRoles.includes(role)) : roles
  const [confirming,setConfirming]=useState("")
  function setManual(value:boolean){setConfirming("");updateManual(value)}
  function setExcluded(value:string[]){setConfirming("");updateSelection(value)}
  const signature=JSON.stringify([id,sendRoles,recipients.map(({r})=>r.phone),readiness.data?.invitation])
  function sendSelected(){
    if(!canSend||busy||!readiness.data?.ready)return
    if(confirming!==signature){setConfirming(signature);return}
    setConfirming("")
    setIssue('')
    start(async()=>{
      try{
        const result=await (await import('./signup-alimtalk-actions')).sendCourseSignup(classId,id,sendRoles)
        setIssue(result?.note ?? '발송 설정과 명부를 확인하세요.')
      }catch{setIssue('발송 이력과 SOLAPI 접수 내역을 확인하세요. 자동으로 다시 보내지 않아요.')}
      await readiness.refetch()
    })
  }
  function simulate(scenario:Scenario){
    if(!demo||busy||!recipients.length)return
    setIssue('')
    setSimulation([])
    start(async()=>{
      try{
        const latest=await studentAccounts()
        const current=latest.students.filter(m=>classId==='all'||m.classIds.includes(classId))
        setTestReady(!!latest.testEnabled && courseSmsEnabled())
        setSimulation(simulateInvites(recipients.map(row=>row.r),current,scenario,latest.invitation))
      }catch{setIssue('명부를 다시 불러오지 못했어요. 모의 발송을 중단했어요.')}
    })
  }
  const studentCount=recipients.filter(({r})=>r.role==='student').length
  const example=recipients.find(row=>row.key===previewKey)??recipients[0]
  function copyLink(r:InviteContact,key:string){
    start(async()=>{
      let url=copy?.key===key?copy.url:''
      try{
        if(!url){
          const path=directPortalEnabled?'/login':r.role==='student'?'/api/auth/course/login?invite='+await issueStudentLink(classId,r.id):await guardianInvitePath(classId,r.id,r.role)
          url=registrationUrl(location.origin,path,r.role!=='student')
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
                <ChoiceInput type="checkbox" className="size-5 accent-primary" disabled={busy} checked={!excluded.includes(key)}
                  onChange={e=>setExcluded(e.target.checked?excluded.filter(v=>v!==key):[...excluded,key])}/>
                {r.label}<span className="ml-auto tabular-nums text-muted-foreground">{r.phone}</span>
              </label>
            })}
            {!m.classIds.length?<p>수강 반 배정과 수강 시작일을 확인하세요.</p>:single&&<>
              {m.status!=='미가입'&&<p className="text-muted-foreground">학생 · {m.status==='연결 완료'?'가입 완료':m.status}</p>}
              {!m.guardians.length&&<p className="text-muted-foreground">보호자 명부 번호가 없거나 형식이 올바르지 않아요.</p>}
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
            {['알림톡 미리보기','가입 링크 복사'].map((label,i)=><ActionControl key={label} type="button" disabled={busy} aria-pressed={manual===(i===1)}
              className={'rounded-lg text-sm font-medium '+(manual===(i===1)?'bg-background text-foreground':'text-muted-foreground')} onClick={()=>setManual(i===1)}>{label}</ActionControl>)}
          </div>}
          {manual&&single?<div className="space-y-3">
            <p className="font-semibold">{members[0].name} · 가입 링크</p>
            <p className="leading-6 text-muted-foreground">복사한 링크는 해당 학생이나 보호자에게 직접 전달하세요. 문자는 발송되지 않아요.</p>
            {rows.map(({r,key})=><div key={key} className="grid gap-2 rounded-xl border p-3">
              <p className="flex flex-wrap justify-between gap-1"><b>{r.label}</b><span className="tabular-nums text-muted-foreground">{r.phone}</span></p>
              {!directPortalEnabled&&r.role==='student'&&<p className="text-xs leading-5 text-muted-foreground">새 링크를 만들면 이전 링크는 만료돼요. 새 링크는 24시간 동안 사용할 수 있어요.</p>}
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
              <b>가입 알림톡</b>
              {recipients.length>1?<NativeSelect aria-label="미리 볼 사람" className="h-11 min-w-0 max-w-full rounded-xl border bg-background px-3" value={example.key} onChange={e=>setPreviewKey(e.target.value)}>
                {recipients.map(({key,r})=><option key={key} value={key}>{r.name} · {r.label}</option>)}
              </NativeSelect>:<span>{example.r.name} · {example.r.label}</span>}
            </div>
            <InvitePreview name={example.r.name} parent={example.r.role!=='student'} invitation={readiness.data?.invitation??invitation} button={canSend&&readiness.data?(example.r.role==='student'?'내 수업 로그인':'학부모 리포트 로그인'):undefined}/>
          </div>:!!rows.length&&<p>받는 사람을 선택하면 알림톡 예시가 보여요.</p>}
          {!members.length&&<p>학생 정보를 찾을 수 없어요.</p>}
          </>}
        </>}
      </div>
      <footer className="flex flex-wrap gap-2 border-t p-4">
        {demo&&!manual&&!!rows.length&&<>
          <p className="w-full text-sm font-semibold">개발용 모의 발송 · 실제 전송 없음</p>
          <div className="flex w-full gap-2">
            <Button variant="secondary" className="flex-1" disabled={busy||!recipients.length} onClick={()=>simulate('success')}>성공 테스트</Button>
            <Button variant="outline" className="flex-1" disabled={busy||!recipients.length} onClick={()=>simulate('failure')}>실패 테스트</Button>
          </div>
          {testReady&&recipients.length===1&&<Button disabled={busy} variant="outline" onClick={async ()=>{
            const {id,role}=recipients[0].r
            if(!await confirmAction('허용된 테스트 번호로 가입 문자를 실제로 1건 보낼까요?'))return
            start(async()=>{
              try{
                const ok=await testSignupText(classId,id,role)
                setIssue(ok?'테스트 문자 접수 완료':'테스트 번호와 발송 설정 또는 SOLAPI 접수 내역을 확인하세요.')
              }catch{setIssue('접수 여부를 확인할 수 없어요. 재시도 전 SOLAPI 내역을 확인하세요.')}
            })
          }}>실제 테스트 문자 1건 보내기</Button>}
          <div role="status" className="max-h-[18dvh] w-full overflow-auto text-sm">
            {busy?'처리 중…':issue}
            {!!simulation.length&&<p>최근 모의 결과 · 성공 {simulation.filter(r=>r.ok).length}건 · 실패 {simulation.filter(r=>!r.ok).length}건</p>}
            {simulation.map((r,i)=><p key={i} className={r.ok?'':'text-destructive'}>{r.recipient} {r.phone} · {r.detail}</p>)}
          </div>
        </>}

        {(!manual||!single)&&!!rows.length&&<p role="status" className="w-full text-xs leading-5 text-muted-foreground">{canSend&&readiness.isLoading?"발송 가능 여부 확인 중…":canSend&&readiness.isError?"발송 상태를 확인하지 못했어요.":canSend&&readiness.data?readiness.data.note:'가입 알림톡 발송 보류 중 · 문자로 대체하지 않아요.'}</p>}
        {confirming===signature&&<AlertMessage className="w-full text-sm font-semibold" >{recipients.filter(({r})=>sendRoles.includes(r.role)).map(({r})=>r.label+" "+r.phone).join(" · ")}에게 보낼까요?</AlertMessage>}
        {confirming===signature&&<Button className="w-full" disabled={busy||!readiness.data?.ready||readiness.isError} onClick={sendSelected}>확인 후 발송</Button>}
        {canSend&&issue&&<p role="status" className="w-full text-sm">{issue}</p>}
        {!single&&!!members.length&&<p role="status"  className="w-full text-center text-sm tabular-nums">학생 {studentCount}건 · 보호자 {recipients.length-studentCount}건</p>}
        <Button className="flex-1 px-2" variant="secondary" disabled={busy} onClick={()=>confirming===signature?setConfirming(''):close()}>{confirming===signature?'다시 선택':fresh?'나중에':'닫기'}</Button>
        {(!manual||!single)&&!!rows.length&&!demo&&confirming!==signature&&<Button className="flex-[2] px-2" disabled={!canSend||busy||!readiness.data?.ready||readiness.isError} onClick={sendSelected}>{busy?'발송 중…':sendRoles.length?sendRoles.length+'건 알림톡 보내기':'발송할 대상이 없어요'}</Button>}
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
