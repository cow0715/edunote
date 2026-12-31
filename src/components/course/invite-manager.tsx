'use client'
import { StudentMembership } from '@/components/students/student-membership'
import { ActionControl, AlertMessage, ChoiceInput } from '@/components/ui/interaction'
import { NativeSelect } from '@/components/ui/native-select'

import {SignupStatus,useSignupHistory} from './signup-status'
import {useState} from 'react'
import {CircleCheck, ChevronDown, Copy} from 'lucide-react'
import {portalLoginUrls} from '@/lib/direct-portal'
import {toast} from '@/components/ui/feedback'
import {useRouter} from 'next/navigation'
import {Button} from '@/components/ui/button'
import {Input} from '@/components/ui/input'
import {type Member} from '@/lib/notice-center'
import {type Invitation} from './invite-preview'
import {InviteDrawer,familyContacts} from './registration-invite'

type Props={
  students:Member[]
  classes:{id:string;name:string}[]
  classId:string
  invitation?:Invitation
  focusId?:string
  editMember:(id:string)=>void
  refreshAccounts:()=>void
}
const filters=['미가입','번호 확인','전체'] as const

function LoginAddresses(){
  const [busy,setBusy]=useState(false)
  const [failed,setFailed]=useState(false)
  async function copy(role:keyof typeof portalLoginUrls,label:string){
    setBusy(true)
    setFailed(false)
    try{
      await navigator.clipboard.writeText(portalLoginUrls[role])
      toast.success(label+' 로그인 주소를 복사했어요.')
    }catch{
      setFailed(true)
    }finally{setBusy(false)}
  }
  return <div id="portal-login-addresses" className="min-w-0 divide-y rounded-panel bg-card px-4">
    {([['student','학생용'],['parent','학부모용']] as const).map(([role,label])=>
      <div key={role} className="flex flex-wrap items-center justify-between gap-2 py-3">
        <div className="min-w-0 flex-[1_1_12rem]">
          <strong>{label}</strong>
          <p className="select-all break-all text-[13px] leading-5 text-muted-foreground">{portalLoginUrls[role]}</p>
        </div>
        <Button variant="secondary" className="ml-auto min-h-11 px-3" disabled={busy}
          aria-label={label+' 로그인 주소 복사'} onClick={()=>copy(role,label)}><Copy/>복사</Button>
      </div>)}
    {failed&&<AlertMessage className="py-3">자동 복사가 안 돼요. 주소를 직접 선택해 복사해 주세요.</AlertMessage>}
  </div>
}

export function InviteManager({students,classes,classId,invitation,focusId,editMember,refreshAccounts}:Props){
  const router=useRouter()
  const history=useSignupHistory()
  const [showAddresses,setShowAddresses]=useState(false)
  const [focused,setFocused]=useState(focusId)
  const [search,setSearch]=useState('')
  const [picked,setPicked]=useState<string[]>([])
  const [review,setReview]=useState<string[]>([])
  const [multi,setMulti]=useState(false)
  const rows=students.filter(m=>classId==='all'||m.classIds.includes(classId)).map(m=>{
    const attention=!!m.classIds.length&&(!['미가입','연결 완료'].includes(m.status)||!m.guardians.length)
    const group=classes.filter(c=>m.classIds.includes(c.id)).map(c=>c.name).join(' · ')
    const pending=familyContacts(m)
    const available=pending.filter(r=>history.data&&!history.isError&&!history.data[m.id+':'+r.role]?.blocked)
    return {m,group,pending,available,attention}
  })
  function matches(row:typeof rows[number],key:typeof filters[number]){
    if(key==='미가입')return !!row.pending.length
    if(key==='번호 확인')return row.attention
    return true
  }
  const [filter,setFilter]=useState<typeof filters[number]>(()=>focusId?'전체':rows.some(r=>r.pending.length)?'미가입':'전체')
  const visible=rows.filter(row=>matches(row,filter)&&(!focused||row.m.id===focused)&&
    [row.m.name,row.group,row.m.phone,...row.m.guardians.map(g=>g.phone)].join(' ').includes(search.trim()))
  const eligible=visible.filter(row=>row.available.length)
  const checked=eligible.length>0&&eligible.every(row=>picked.includes(row.m.id))
  const chosen=rows.filter(row=>picked.includes(row.m.id)&&row.available.length)
  const hidden=chosen.filter(row=>!visible.includes(row)).length
  const reviewRows=rows.filter(row=>review.includes(row.m.id)).map(row=>row.m)
  function finish(){setReview([]);refreshAccounts()}
  return <div className="grid min-w-0 gap-2 sm:gap-3 pb-24 text-sm [&_button]:min-h-11">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <Button variant="ghost" className="min-h-11 px-2" aria-expanded={showAddresses} aria-controls="portal-login-addresses"
        onClick={()=>setShowAddresses(!showAddresses)}>공통 로그인 주소<ChevronDown className={showAddresses?'rotate-180':''}/></Button>
      <Button variant="secondary" disabled={!multi&&!eligible.length} onClick={()=>{setMulti(!multi);setPicked([])}}>{multi?'선택 취소':'여러 명 선택'}</Button>
    </div>
    {showAddresses&&<LoginAddresses/>}
    <nav aria-label="학생별 가입 상태" className="grid grid-cols-3 gap-1 rounded-xl bg-muted p-1">
      {filters.map(f=><ActionControl key={f} aria-pressed={filter===f&&!focused} className={'flex flex-col items-center justify-center gap-1 rounded-lg text-xs font-medium sm:flex-row sm:gap-2 sm:text-sm '+(filter===f&&!focused?'bg-background text-primary':'text-muted-foreground hover:text-foreground')}
        onClick={()=>{setFocused(undefined);setFilter(f);setSearch('')}}>
        {f} <b className="tabular-nums">{rows.filter(row=>matches(row,f)).length}명</b>
      </ActionControl>)}
    </nav>
    <div className="flex flex-wrap gap-2">
      <Input aria-label="이름 검색" className="min-h-11 min-w-0 flex-[2] text-base" type="search" placeholder="이름, 번호 뒷자리" value={search}
        onChange={e=>{if(focused)setFilter('전체');setFocused(undefined);setSearch(e.target.value)}}/>
      <NativeSelect aria-label="수강반 필터" className="min-h-11 min-w-0 w-28 flex-1 rounded-xl border bg-background px-2 sm:max-w-56" value={classId}
        onChange={e=>router.push('/students?view=accounts&classId='+e.target.value)}>
        <option value="all">전체 반</option>{classes.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}
      </NativeSelect>
    </div>
    {focused&&visible.length>0&&<Button className="justify-self-start" variant="ghost" onClick={()=>setFocused(undefined)}>전체 학생 보기</Button>}
    {!focused&&filter==='미가입'&&<p className="break-keep text-[13px] leading-5 text-muted-foreground">학생 또는 보호자가 미가입인 학생 수예요. 보호자는 도착 후 24시간이 지나면 한 명씩 한 번 더 안내할 수 있어요.</p>}
    {filter==='번호 확인'&&<p className="text-muted-foreground">학생의 번호·동의 상태 또는 보호자 연락처를 확인하세요. 번호가 다르면 본인에게 연락처를 확인한 뒤 공통 로그인 주소를 안내하세요.</p>}
    {history.isError?<Button variant="outline" onClick={()=>void history.refetch()}>발송 이력 다시 불러오기</Button>:
      history.isLoading&&<p role="status">발송 이력 확인 중…</p>}
    {multi&&<label className="flex min-h-11 items-center gap-2 px-3">
      <ChoiceInput className="size-4 accent-primary" type="checkbox" disabled={!eligible.length} checked={checked}
        onChange={()=>setPicked(checked?picked.filter(id=>!eligible.some(r=>r.m.id===id)):[...new Set([...picked,...eligible.map(r=>r.m.id)])])}/>
      발송 이력 확인 후 {eligible.length}명 모두 선택
    </label>}
    <ul className="min-w-0 divide-y rounded-panel bg-card empty:hidden">{visible.map(({m,group,pending,available,attention})=>{
      const state=(role:string,label:string,base:string)=>{
        const status=base==='연결 완료'?'가입 완료':base
        return <span key={role} className="flex flex-wrap items-baseline gap-x-2">
          <span className="text-muted-foreground">{label}</span>
          <span className={status==='미가입'?'font-medium text-primary':'font-medium'}>{status==='가입 완료'&&<CircleCheck aria-hidden className="mr-1 inline size-4 text-primary"/>}{status}</span>
          {history.data&&!history.isError&&(role!=='student'||m.phone)&&<SignupStatus record={history.data[m.id+':'+role]}/>}
          {base==='미가입'&&role==='student'&&m.invited&&<span className="text-muted-foreground">링크 발급됨</span>}
        </span>
      }
      return <li key={m.id} className={'flex flex-wrap items-center gap-3 p-3 sm:p-4 '+(multi&&picked.includes(m.id)?'bg-primary/5':'')}>
        {multi&&<ChoiceInput type="checkbox" aria-label={m.name+' 선택'} className="size-5 shrink-0 accent-primary" disabled={!available.length}
          checked={picked.includes(m.id)&&!!available.length} onChange={e=>setPicked(e.target.checked?[...picked,m.id]:picked.filter(id=>id!==m.id))}/>}
        <div className="min-w-0 flex-[1_1_12rem]">
          <div className="flex flex-wrap items-baseline gap-x-2"><b>{m.name}</b><span className="break-all text-[13px] text-muted-foreground">{group||'현재 수강 중인 반 없음'}</span></div>
          {m.classIds.length>0&&<div className="mt-2 grid gap-1 text-[13px] leading-5">
            {state('student','학생',m.status)}
            {m.guardians.map(g=>state(g.role,g.label,g.linked?'연결 완료':'미가입'))}
            {!m.guardians.length&&<span>보호자 · 번호 없음</span>}
          </div>}
          {!multi && <StudentMembership member={m} />}
        </div>
        {!multi&&<div className="ml-auto flex shrink-0 flex-col gap-1 sm:flex-row">
          {(!pending.length||attention&&filter==='번호 확인')?
            <Button variant="secondary" className="px-3" onClick={()=>editMember(m.id)}>{attention?'번호 확인':'학생 정보'}</Button>:
            <Button variant="secondary" className="px-3" onClick={()=>setReview([m.id])}>{available.length||!history.data?'가입 안내':pending.some(r=>history.data?.[m.id+':'+r.role]?.remind)?'다시 안내':'안내 내역'}</Button>}
        </div>}
      </li>
    })}</ul>
    {!visible.length&&<div className="py-8 text-center">
      <p>{search?'검색 결과가 없어요.':filter==='미가입'?'미가입자가 없어요.':'해당하는 학생이 없어요.'}</p>
      <Button variant="ghost" onClick={()=>{setFocused(undefined);setSearch('');setFilter('전체')}}>전체 학생 보기</Button>
    </div>}
    {multi&&<div className="sticky bottom-0 z-10 flex flex-wrap items-center justify-between gap-2 border-t bg-background py-3">
      <span>학생 {chosen.length}명 선택{hidden>0?' · 목록 밖 '+hidden+'명 포함':''}</span>
      <Button disabled={!chosen.length} onClick={()=>setReview(chosen.map(row=>row.m.id))}>받는 사람 선택 · {chosen.reduce((n,r)=>n+r.available.length,0)}건</Button>
    </div>}
    {review.length>0&&<InviteDrawer classId={classId} members={reviewRows} invitation={invitation} close={finish}/>}
  </div>
}
