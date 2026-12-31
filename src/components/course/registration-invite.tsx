'use client'
import { AlertMessage, ChoiceInput } from '@/components/ui/interaction'
import { confirmAction } from '@/components/ui/confirm-action'
import { NativeSelect } from '@/components/ui/native-select'


import {courseSmsEnabled} from '@/lib/course-channel-policy'
import {simulateInvites,type Scenario} from '@/lib/invite-simulation'
import {useState,useTransition} from 'react'
import {useQuery} from '@tanstack/react-query'
import {Dialog,DialogContent,DialogTitle,DialogDescription} from '@/components/ui/dialog'
import {Button} from '@/components/ui/button'
import {inviteContacts,type Member} from '@/lib/notice-center'
import {SignupStatus,useSignupHistory} from './signup-status'
import {InvitePreview,type Invitation} from './invite-preview'
import {testSignupText,studentAccounts} from './notice-actions'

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
  const [busy,start]=useTransition()
  const rows=members.flatMap(m=>familyContacts(m).filter(r=>!assistant || r.role==='student').map(r=>({r,key:recipientKey(classId,m,r.role)})))
  const single=members.length===1
  const [previewKey,setPreviewKey]=useState('')
  const excluded=selection??(fresh?rows.filter(({r})=>r.role!=='student').map(row=>row.key):[])
  const history=useSignupHistory(!assistant&&!!members.length)
  const checking=!assistant&&(history.isLoading||history.isError)
  const available=rows.filter(({r})=>assistant||(!checking&&!history.data?.[r.id+':'+r.role]?.blocked))
  const recipients=available.filter(row=>!excluded.includes(row.key))
  const blocked=!assistant&&!checking&&available.length<rows.length
  const demo=process.env.NODE_ENV==='development'&&!assistant&&process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/$/,'')==='https://otlyfjciikngdoazjusq.supabase.co'
  const [simulation,setSimulation]=useState<ReturnType<typeof simulateInvites>>([])
  const [testReady,setTestReady]=useState(false)
  const [issue,setIssue]=useState('')
  const canSend=process.env.NODE_ENV==='production'&&recipients.length>0
  const readiness=useQuery({
    queryKey:['signup-readiness',classId,recipients.map(({key,r})=>[key,r.phone])],enabled:canSend,retry:false,gcTime:0,refetchInterval:60000,
    queryFn:async()=>{
      const {courseSignupReadiness}=await import('./signup-alimtalk-actions')
      const targets=[]
      const seen=new Set<string>()
      let note='가입 상태와 번호를 확인해 주세요.'
      for(const {r,key} of recipients){
        const result=await courseSignupReadiness(classId,r.id,[r.role])
        if(!result?.ready||!('proof' in result)||!result.recipient||seen.has(result.recipient)||!result.masked||!r.phone.endsWith(result.masked)){
          if(result?.note&&!result.ready)note=result.note
          continue
        }
        seen.add(result.recipient)
        targets.push({key,r,proof:result.proof,invitation:result.invitation})
      }
      return {targets,ready:!!targets.length,invitation:targets[0]?.invitation,note:targets.length?
        '발송 가능 '+targets.length+'건 · 중복 또는 조건 미충족 '+(recipients.length-targets.length)+'건 제외':note}
    }
  })
  const targets=readiness.data?.targets??[]
  const [confirming,setConfirming]=useState('')
  function setExcluded(value:string[]){setConfirming('');updateSelection(value)}
  const signature=JSON.stringify(targets.map(t=>[t.key,t.proof]))
  function sendSelected(){
    if(!canSend||busy||!readiness.data?.ready||readiness.isError)return
    if(confirming!==signature){setConfirming(signature);return}
    setConfirming('')
    setIssue('')
    start(async()=>{
      const notes=[]
      try{
        const {confirmedSignup}=await import('./signup-alimtalk-actions')
        for(const {r,proof} of targets){
          try{
            const result=await confirmedSignup(classId,r.id,[r.role],proof)
            notes.push(r.name+' · '+(result?.note??'상태 변경 · 제외'))
          }catch{notes.push(r.name+' · 결과 확인 필요')}
        }
        setIssue(notes.join(' / '))
      }finally{
        if(!assistant)await history.refetch()
        await readiness.refetch()
      }
    })
  }
  function remind(r:typeof rows[number]['r']){
    if(busy)return
    start(async()=>{
      try{
        const api=await import('./signup-alimtalk-actions')
        const preview=await api.courseSignupReadiness(classId,r.id,[r.role])
        if(!preview?.ready||!('proof' in preview)||!preview.masked||!r.phone.endsWith(preview.masked)){setIssue('가입 상태와 번호를 다시 확인해 주세요.');return}
        if(!await confirmAction(r.name+' 학생 '+r.label+' '+r.phone+'에 가입 안내를 한 번 더 보낼까요? 이번이 마지막 안내예요.'))return
        const result=await api.confirmedSignup(classId,r.id,[r.role],preview.proof,true)
        setIssue(result?.note??'재안내 대상이 변경됐어요. 상태를 확인해 주세요.')
        await history.refetch()
      }catch{setIssue('발송 이력에서 결과를 확인해 주세요.')}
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
  const families=members.map(m=><fieldset key={m.id} className="min-w-0 space-y-2">
            <legend className="mb-2 font-semibold">{m.name}</legend>
            {rows.filter(row=>row.r.id===m.id).map(({key,r})=>{
              const record=assistant?undefined:history.data?.[r.id+':'+r.role]
              const disabled=checking||record?.blocked
              return <div key={key}><label className="flex min-h-12 cursor-pointer flex-wrap items-center gap-2 rounded-xl border px-3 py-2 has-checked:border-primary/50 has-checked:bg-primary/5 has-disabled:cursor-default">
                <ChoiceInput type="checkbox" className="size-5 accent-primary" disabled={busy||disabled} checked={!disabled&&!excluded.includes(key)}
                  onChange={e=>setExcluded(e.target.checked?excluded.filter(v=>v!==key):[...excluded,key])}/>
                {r.label} · 미가입<span className="ml-auto tabular-nums text-muted-foreground">{r.phone}</span>
                {!assistant&&!checking&&<span className="w-full text-[13px]"><SignupStatus record={record}/></span>}
              </label>
              {single&&r.role!=='student'&&record?.availableAt&&<div className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                {record.remind?<Button variant="secondary" disabled={busy} onClick={()=>remind(r)}>{r.label} 한 번 더 안내</Button>:
                  <span>{new Date(record.availableAt).toLocaleString('ko-KR',{timeZone:'Asia/Seoul'})}부터 재안내 가능</span>}
              </div>}
              </div>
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
          {!assistant&&history.isError&&<Button variant="outline" onClick={()=>void history.refetch()}>발송 이력 다시 불러오기</Button>}
          {!assistant&&history.isLoading&&<p role="status">발송 이력 확인 중…</p>}
          {blocked&&<p className="break-keep leading-6 text-muted-foreground">기존 발송 이력이 있는 대상은 제외했어요. {!assistant&&'카카오 가입 현황 상단에서 공통 로그인 주소를 복사할 수 있어요.'}</p>}
          <p className="font-semibold">{rows.length?'받는 사람':'가입 안내가 필요한 사람이 없어요.'}</p>
          {!single&&rows.length>1&&<div className="flex flex-wrap gap-2">
            {(['전체','학생만','보호자만'] as const).map(label=><Button key={label} aria-pressed={label==='전체'?recipients.length===available.length:recipients.length>0&&recipients.length===available.filter(({r})=>(r.role==='student')===(label==='학생만')).length&&(label==='학생만'?studentCount===recipients.length:studentCount===0)} className="flex-1 aria-pressed:bg-foreground aria-pressed:text-background" variant="secondary" size="sm" disabled={busy||!available.some(({r})=>label==='전체'||(r.role==='student')===(label==='학생만'))}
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
          </div>:!!available.length&&<p>받는 사람을 선택하면 알림톡 예시가 보여요.</p>}
          {!members.length&&<p>학생 정보를 찾을 수 없어요.</p>}
        </>}
      </div>
      <footer className="flex flex-wrap gap-2 border-t p-4">
        {demo&&!!rows.length&&<>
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

        {!!available.length&&<p role="status" className="w-full text-xs leading-5 text-muted-foreground">{canSend&&readiness.isLoading?"발송 가능 여부 확인 중…":canSend&&readiness.isError?"발송 상태를 확인하지 못했어요.":canSend&&readiness.data?readiness.data.note:'가입 알림톡 발송 보류 중 · 문자로 대체하지 않아요.'}</p>}
        {confirming===signature&&<AlertMessage className="max-h-[25dvh] w-full overflow-y-auto text-sm font-semibold" >{targets.map(({r})=>r.name+" "+r.label+" "+r.phone).join(" · ")}에게 보낼까요?</AlertMessage>}
        {confirming===signature&&<Button className="w-full" disabled={busy||!readiness.data?.ready||readiness.isError} onClick={sendSelected}>확인 후 발송</Button>}
        {!demo&&issue&&<p role="status" className="max-h-[22dvh] w-full overflow-y-auto text-sm">{issue}</p>}
        {!single&&!!members.length&&<p role="status"  className="w-full text-center text-sm tabular-nums">학생 {studentCount}건 · 보호자 {recipients.length-studentCount}건</p>}
        <Button className="flex-1 px-2" variant="secondary" disabled={busy} onClick={()=>confirming===signature?setConfirming(''):close()}>{confirming===signature?'다시 선택':fresh?'나중에':'닫기'}</Button>
        {!!available.length&&!demo&&confirming!==signature&&<Button className="flex-[2] px-2" disabled={!canSend||busy||!readiness.data?.ready||readiness.isError} onClick={sendSelected}>{busy?'발송 중…':!canSend&&recipients.length?recipients.length+'건 알림톡 보내기':readiness.isLoading?'대상 확인 중…':targets.length?targets.length+'건 알림톡 보내기':'발송할 대상이 없어요'}</Button>}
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
