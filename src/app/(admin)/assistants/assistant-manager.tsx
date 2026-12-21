'use client'

import Link from 'next/link'
import { useActionState, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { ChevronLeft, Ellipsis, X, SlidersHorizontal, ArrowUpRight, Plus, RefreshCw, Search, UserPlus, UserRoundCog } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem } from '@/components/ui/dropdown-menu'
import { Sheet, SheetClose, SheetContent, SheetTrigger, SheetTitle, SheetDescription } from '@/components/ui/sheet'
import { loadAssistantDirectory, manageAssistant } from './actions'

type Directory=Awaited<ReturnType<typeof loadAssistantDirectory>>
type AssistantRow=Directory['rows'][number]
type Selection={row:AssistantRow;op:'name'|'cancel'|'revoke'|'send'}
const date=(iso:string)=>new Intl.DateTimeFormat('ko-KR',{timeZone:'Asia/Seoul',month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'}).format(new Date(iso))

function status(row:AssistantRow) {
  if(row.linked)return '연결 완료'
  if(row.legacy)return '기존 초대 종료'
  if(row.expired)return '링크 만료'
  switch(row.delivery) {
    case 'delivered':return '전달 완료'
    case 'accepted':return '발송 접수'
    case 'sending':return '접수 확인 중'
    case 'unknown':return '발송 확인 필요'
    case 'failed':return '발송 실패'
    default:return '미발송'
  }
}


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

export function AssistantDirectory({scope,initialClass}:{scope?:string;initialClass?:string}) {
  const {data,error,isFetching,refetch}=useQuery({
    queryKey:['assistant-directory',scope??'all'], queryFn:()=>loadAssistantDirectory(scope),
    staleTime:0,gcTime:0,retry:false,refetchOnWindowFocus:false,
  })
  if(error||!data)return <div className="grid justify-items-start gap-3 p-6">
    {!scope&&<h1 className="text-2xl font-bold">조교 관리</h1>}
    {error?<><p role="alert">명단을 열 수 없어요. 강사 계정과 담당 반을 확인해 주세요.</p>
      <Button variant="outline" disabled={isFetching} onClick={()=>void refetch()}>다시 불러오기</Button></>:
      <p role="status" className="text-sm text-muted-foreground">조교 명단을 불러오는 중…</p>}
  </div>
  return <Roster directory={data} scope={scope} initialClass={initialClass} loading={isFetching} reload={()=>void refetch()}/>
}

function Roster({directory,scope,initialClass,loading,reload}:{
  directory:Directory;scope?:string;initialClass?:string;loading:boolean;reload:()=>void
}) {
  const {classes,rows,readOnly,ready}=directory
  const [filter,setFilter]=useState(scope??initialClass??'')
  const [search,setSearch]=useState('')
  const [state,setState]=useState('전체')
  const [choice,choose]=useState<Selection|null>(null)
  const [editor,setEditor]=useState<{source?:AssistantRow}|null>(null)
  const [failure,setFailure]=useState('')
  const [message,setMessage]=useState('')
  const [,submit,pending]=useActionState(async (prev:{ok:boolean;message:string},form:FormData)=>{
    try {
      const result=await manageAssistant(prev,form)
      if(!result.ok){setFailure(result.message);return result}
      if(form.get('op')==='create'){
        setSearch('')
        setState('전체')
        if(!scope&&!form.getAll('classId').includes(filter))setFilter('')
      }
      choose(null)
      setEditor(null)
      setFailure('')
      setMessage(result.message)
      reload()
      return result
    } catch {
      const message='처리 결과를 확인하지 못했어요. 다시 요청하기 전에 명단을 새로고침해 주세요.'
      setFailure(message)
      return {ok:false,message}
    }
  },{ok:true,message:''})
  const locked=pending||loading||readOnly
  const label=(id:string)=>classes.find(c=>c.id===id)?.name??'담당 반'
  const sendLabel=(row:AssistantRow)=>row.sent?'재발송':'알림톡 발송'
  const action=choice?.op==='name'?'이름 등록':choice?.op==='revoke'?'권한 해제':choice?.op==='cancel'?'초대 취소':choice?sendLabel(choice.row):''
  const reset=()=>{setSearch('');setState('전체');if(!scope)setFilter('')}
  const start=(source?:AssistantRow)=>{setFailure('');setMessage('');setEditor({source})}
  const confirm=(selection:Selection)=>{setFailure('');setMessage('');choose(selection)}
  const matching=rows.filter(r=>(!filter||r.classId===filter)&&
    [r.name,r.phone,label(r.classId)].some(s=>s.toLowerCase().includes(search.trim().toLowerCase())))
  const people=new Map<string,AssistantRow[]>()
  for(const row of matching){
    const group=people.get(row.person)??[]
    group.push(row)
    people.set(row.person,group)
  }
  const tabs=['전체','미연결','연결 완료']
  const count=(key:string)=>[...people].filter(([,items])=>key==='전체'||items.every(r=>r.linked)===(key==='연결 완료'))
  const groups=count(state)
  const back=()=>{choose(null);setEditor(null);setFailure('')}
  const title=editor?(editor.source?'담당 반 추가':'조교 등록'):action
  const content=(editor||choice)&&<>
    <header className="flex min-h-[68px] shrink-0 items-center border-b px-4 pr-16">
      <Button variant="ghost" className="min-h-11 text-muted-foreground" disabled={pending} onClick={back}><ChevronLeft aria-hidden/>조교 관리</Button>
    </header>
    <div className="px-5 pt-6 sm:px-7">
      <h2 className="text-xl font-bold tracking-tight">{title}</h2>
      {scope&&<p className="mt-2 flex items-baseline gap-3"><span className="shrink-0 text-sm text-muted-foreground">담당 반</span><strong className="break-all">{label(scope)}</strong></p>}
    </div>
    {editor&&<Registration source={editor.source} options={classes.filter(c=>!editor.source||!rows.some(r=>r.person===editor.source?.person&&r.classId===c.id))}
      initial={editor.source?'':filter} scope={scope} pending={pending} submit={submit} failure={failure} ready={ready}/>}
    {choice&&<form action={submit} className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto p-5 text-sm sm:p-7">
      <div className="break-all rounded-xl bg-muted p-4">
        {!scope&&<p className="mb-1">{label(choice.row.classId)}</p>}
        <strong>{choice.row.name}</strong> · {choice.row.phone}
      </div>
      {choice.op==='name'?<label className="grid gap-2 font-medium">조교 이름
        <Input name="name" required maxLength={40} autoComplete="off" className="min-h-11 text-base"/>
        <span className="font-normal text-muted-foreground">내가 담당하는 다른 반에서도 같은 계정의 빈 이름을 채워요.</span>
      </label>:<p className="break-keep leading-6">
        {choice.op==='revoke'?'이 반의 학생과 수업 기록에 대한 접근 권한이 사라집니다. 다른 반의 권한은 유지됩니다.':
            choice.op==='cancel'?'이 등록을 삭제하고 기존 초대 링크를 무효화합니다.':
            choice.row.sent?'이전 링크는 즉시 만료됩니다. 발송 여부가 불확실하면 먼저 SOLAPI 내역을 확인해 주세요.':'등록된 번호로 담당 반 초대 알림톡을 보냅니다.'}
      </p>}
      {failure&&<p role="alert" className="text-destructive">{failure}</p>}
      <input type="hidden" name="op" value={choice.op}/>
          <input type="hidden" name="classId" value={choice.row.classId}/>
          <input type="hidden" name="id" value={choice.row.id}/>
          <input type="hidden" name="revision" value={choice.row.revision}/>
      <Button type="submit" variant={choice.op==='send'||choice.op==='name'?'action':'destructive'} className="min-h-12" disabled={pending}>{pending?'처리 중…':action}</Button>
    </form>}
  </>
  if(scope&&content)return content
  if(!classes.length)return <div className="grid justify-items-start gap-4">
    <h1 className="text-2xl font-bold">조교 관리</h1>
    <p>조교를 등록하려면 운영 중인 수업이 필요해요.</p><Link href="/dashboard" className="text-primary underline">수업 목록</Link>
  </div>

  const register=<Button variant="action" className="min-h-11" disabled={locked||!!filter&&!classes.some(c=>c.id===filter)} onClick={()=>start()}>
    <UserPlus aria-hidden/>조교 등록
  </Button>
  const refresh=<Button variant="ghost" size="icon" aria-label="조교 명단 새로고침" className="size-11 shrink-0" disabled={loading||pending} onClick={()=>{setMessage('');reload()}}>
    <RefreshCw aria-hidden className={loading?'motion-safe:animate-spin':''}/>
  </Button>
  return <div className={scope?'min-h-0 overflow-y-auto px-5 pb-8 text-sm sm:px-7':'mx-auto max-w-5xl text-sm'}>
    {scope?<header className="mb-4 border-b pb-4">
      <h2 className="flex min-h-[68px] items-center text-xl font-bold">조교 관리</h2>
      <div className="flex items-center justify-between gap-3"><strong className="break-all text-base">{label(scope)}</strong>{register}</div>
    </header>:<div className="mb-2 flex items-center justify-between gap-2 sm:mb-5">
      <h1 className="sr-only text-2xl font-bold tracking-tight sm:not-sr-only sm:text-2xl">조교 관리</h1>
      <span className="text-muted-foreground sm:hidden">조교 <b className="text-foreground">{groups.length}명</b> · 배정 {groups.flatMap(([,items])=>items).length}건</span>
      {register}
    </div>}
    {readOnly&&<p role="status" className="mb-3 rounded-xl bg-muted p-3">현재 명단만 조회할 수 있어요.</p>}
    {message&&<p role="status" className="mb-3 rounded-xl bg-muted p-3">{message}</p>}
    <div className="flex items-center gap-1 sm:gap-2">
      <label className="relative min-w-0 flex-1">
        <Search aria-hidden size={17} className="absolute left-3 top-3.5 text-muted-foreground"/>
        <Input type="search" value={search} onChange={e=>setSearch(e.target.value)} aria-label="조교 검색" placeholder={scope?'이름 또는 번호 끝자리':'이름, 번호 끝자리, 반 이름'} className="min-h-11 bg-card pl-9 text-base sm:text-sm"/>
      </label>
      {!scope&&<div className="relative rounded-xl focus-within:ring-2 focus-within:ring-ring">
        <span className={'grid size-11 place-items-center rounded-xl border sm:hidden '+(filter?'bg-primary/10 text-primary':'bg-card')}><SlidersHorizontal size={17}/></span>
        <select aria-label="담당 반 필터" value={filter} onChange={e=>{setFilter(e.target.value);setState('전체');setSearch('')}}
        className="absolute inset-0 size-full cursor-pointer opacity-0 sm:static sm:h-11 sm:w-52 sm:rounded-xl sm:border sm:bg-card sm:px-3 sm:opacity-100">
        <option value="">전체 반</option>
        {filter&&!classes.some(c=>c.id===filter)&&<option value={filter}>조회할 수 없는 반</option>}
        {classes.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}
      </select>
      </div>}
      {refresh}
    </div>
    {!scope&&filter&&<button className="flex min-h-11 items-center gap-2 break-all text-primary sm:hidden" onClick={()=>setFilter('')}>{label(filter)}<X size={16}/></button>}
    <div className="my-2 flex items-center sm:my-3 justify-between gap-2">
      <div role="group" aria-label="조교별 연결 상태" className={'flex w-full rounded-[18px] bg-muted p-1 '+(scope?'':'sm:w-auto')}>
        {tabs.map(key=><button key={key} aria-pressed={key===state} onClick={()=>setState(key)}
          className="flex min-h-11 flex-auto items-center justify-center gap-1.5 whitespace-nowrap rounded-[14px] px-1 text-[13px] font-medium text-muted-foreground aria-pressed:bg-background aria-pressed:text-foreground sm:px-4">
          {key}<span className="tabular-nums">{count(key).length}명</span>
        </button>)}
      </div>
      {!scope&&<p aria-live="polite" className="hidden tabular-nums text-muted-foreground sm:block">조교 {groups.length}명 · 반 배정 {groups.flatMap(([,items])=>items).length}건</p>}
    </div>
    {groups.some(([,items])=>items.some(r=>r.linked)&&items.some(r=>!r.linked))&&<p className="mb-3 text-muted-foreground">미연결에는 일부 반만 연결된 조교도 포함돼요.</p>}
    {!groups.length?<div className="grid justify-items-center gap-3 rounded-[20px] border border-dashed p-8 text-center">
      <p className="font-semibold">{!rows.length?'아직 등록한 조교가 없어요.':'조건에 맞는 조교가 없어요.'}</p>
      {!rows.length?<p className="text-muted-foreground">조교를 등록한 뒤 담당 반별로 초대를 보내세요.</p>:
        <Button variant="outline" className="min-h-11" onClick={reset}>필터 초기화</Button>}
    </div>:<div className="overflow-hidden rounded-[20px] border bg-card">
      {!scope&&<div className="hidden grid-cols-[30%_1fr_10rem_9rem] border-b bg-muted/50 px-5 py-3 text-[13px] font-medium text-muted-foreground lg:grid">
        <span>조교</span><span>담당 반</span><span>연결 상태</span><span className="pr-2 text-right">관리</span>
      </div>}
      <ul className="divide-y">
      {groups.map(([id,items])=>{
        const first=items[0]
        const extra=!scope&&!first.legacy&&classes.some(c=>!rows.some(r=>r.person===id&&r.classId===c.id))

        return <li key={id} className={'grid min-w-0 items-start px-4 py-3 '+(scope?'':'lg:grid-cols-[30%_1fr] lg:px-5')}>
          <div className="flex min-w-0 flex-wrap items-center justify-between gap-1 lg:justify-start lg:pr-3">
            <div className="grid min-w-0 gap-0.5">
              <strong className="break-all text-[15px] font-semibold">{first.name}</strong>
              {!first.legacy&&<span className="text-[13px] tabular-nums text-muted-foreground">{first.phone}</span>}
            </div>
            {first.unnamed&&first.linked&&<Button variant="ghost" size="sm" className="min-h-11 text-primary" disabled={locked} onClick={()=>confirm({row:first,op:'name'})}>이름 등록</Button>}
            {extra&&<Button variant="ghost" size="sm" className="min-h-11 text-primary" disabled={locked} onClick={()=>start(first)}><Plus aria-hidden/>반 추가</Button>}
          </div>
          <ul className="min-w-0 divide-y">
            {items.map(row=><li key={row.id} className={'grid min-w-0 items-center gap-y-1 py-1 first:pt-0 last:pb-0 '+(scope?'grid-cols-[1fr_auto]':'grid-cols-[1fr_auto_auto] lg:grid-cols-[1fr_10rem_9rem]')}>
              {!scope&&<Link className="flex min-h-11 min-w-0 items-center break-all pr-2 font-medium hover:underline" href={'/dashboard/'+row.classId}>{label(row.classId)}</Link>}
              <div className="grid justify-items-start gap-1">
                <span className={'inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs font-medium '+(row.linked?'bg-primary/10 text-primary':row.delivery==='failed'||row.expired?'bg-destructive/10 text-destructive':'bg-muted')}>
                  {row.linked&&<span className="size-1.5 rounded-full bg-current"/>}{status(row)}
                </span>
                {row.joined||row.expires||row.sent?<span className="text-xs tabular-nums text-muted-foreground">{row.joined?date(row.joined)+' 연결':row.expires?date(row.expires)+' 만료':row.sent?date(row.sent)+' 요청':''}</span>:null}
                
              </div>
              <div className="flex items-center justify-end">
                {!row.linked&&!row.legacy&&ready&&<Button size="sm" variant="outline" className="min-h-11" disabled={locked} onClick={()=>confirm({row,op:'send'})}>{sendLabel(row)}</Button>}
                <DropdownMenu>
                  <DropdownMenuTrigger asChild><Button variant="ghost" size="icon" className="size-11" disabled={locked} aria-label={row.name+' '+label(row.classId)+' 관리'}><Ellipsis aria-hidden/></Button></DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    <DropdownMenuItem className="min-h-11" variant="destructive" onSelect={()=>confirm({row,op:row.linked?'revoke':'cancel'})}>{row.linked?'권한 해제':'초대 취소'}</DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
              {!readOnly&&!row.linked&&(row.legacy||!ready)&&<p className="col-span-full text-xs text-muted-foreground">{row.legacy?'이전 초대를 취소하고 번호로 다시 등록해 주세요.':'현재 알림톡 발송을 사용할 수 없어요.'}</p>}
            </li>)}
          </ul>
        </li>
      })}
      </ul>
    </div>}
    {scope?<Link href="/assistants" className="mt-3 inline-flex min-h-11 items-center gap-1 font-medium text-muted-foreground hover:text-foreground">
      전체 조교 보기<ArrowUpRight aria-hidden size={16}/></Link>:
      <Sheet open={!!content} onOpenChange={open=>{if(!open&&!pending)back()}}>
        <SheetContent showCloseButton={false} className={panel}>
          <SheetTitle className="sr-only">{title}</SheetTitle>
          <SheetDescription className="sr-only">담당 반 및 조교 정보 관리</SheetDescription>
          <Close/>{content}
        </SheetContent>
      </Sheet>}
  </div>
}

function Registration({options,source,initial,scope,pending,submit,failure,ready}:{
  options:Directory['classes'];source?:AssistantRow;initial:string;scope?:string;pending:boolean
  submit:(data:FormData)=>void;failure:string;ready:boolean
}) {
  const [picked,pick]=useState<string[]>(initial?[initial]:[])
  const [name,setName]=useState('')
  const [phone,setPhone]=useState('')
  return <form action={submit} className="flex min-h-0 flex-1 flex-col text-sm">
    <div className="grid min-h-0 content-start gap-5 overflow-y-auto px-5 py-6 sm:px-7">
    <input type="hidden" name="op" value="create"/>
    {source?<div className="rounded-xl bg-muted p-3">
      <input type="hidden" name="source" value={source.id}/>
      <input type="hidden" name="sourceRevision" value={source.revision}/>
      <strong>{source.name}</strong> · {source.phone}
    </div>:<>
      <label className="grid gap-2 font-medium">조교 이름
        <Input name="name" required maxLength={40} autoComplete="off" readOnly={pending} value={name} onChange={e=>setName(e.target.value)} placeholder="이름 입력" className="min-h-11 text-base"/>
      </label>
      <label className="grid gap-2 font-medium">휴대폰 번호
        <Input type="tel" name="phone" required maxLength={18} autoComplete="off" readOnly={pending} value={phone} onChange={e=>setPhone(e.target.value)} placeholder="010-0000-0000" className="min-h-11 text-base"/>
      </label>
    </>}
    {!scope&&
      <fieldset className="min-w-0">
        <legend className="mb-2 font-semibold">담당 반 <span className="text-primary">{picked.length}개 선택</span></legend>
        <div className="max-h-52 divide-y overflow-y-auto rounded-xl border px-3">
          {options.map(c=><label key={c.id} className="flex min-h-12 cursor-pointer items-center gap-3 break-all py-1">
            <input type="checkbox" checked={picked.includes(c.id)} disabled={pending} className="size-4 shrink-0 accent-primary"
              onChange={e=>pick(e.target.checked?[...picked,c.id]:picked.filter(id=>id!==c.id))}/>{c.name}
          </label>)}
        </div>
      </fieldset>}
    {picked.map(id=><input key={id} type="hidden" name="classId" value={id}/>)}
    {failure&&<p role="alert" className="text-destructive">{failure}</p>}
    <div className="grid gap-1 break-keep rounded-xl bg-muted p-4 leading-6 text-muted-foreground">
      <p className="font-medium text-foreground">{ready?'등록 후 반별로 초대 알림톡을 보내세요.':'지금은 알림톡 발송 없이 명단에만 등록돼요.'}</p>
      <p>초대 링크에서 카카오 인증을 마친 조교는 담당 반의 학생 명단과 수업 기록을 볼 수 있어요.</p>
    </div>
    </div>
    <div className="mt-auto shrink-0 border-t px-5 pt-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:mt-0 sm:border-0 sm:px-7 sm:pt-0">
      <Button type="submit" variant="action" className="min-h-12 w-full" disabled={pending||!picked.length||(!source&&(!name.trim()||!phone.trim()))}>
        {pending?'등록 중…':source?'담당 반 추가':'조교 등록'}
      </Button>
    </div>
  </form>
}
