'use client'
import { ChoiceInput } from '@/components/ui/interaction'
import { ViewStatus } from '@/components/ui/view-status'
import { confirmAction } from '@/components/ui/confirm-action'

import {blockedNotice} from '@/lib/notice-center'
import {useState} from 'react'
import {useQuery} from '@tanstack/react-query'
import {ChevronLeft,Smartphone,X} from 'lucide-react'
import {Button} from '@/components/ui/button'
import {Input} from '@/components/ui/input'
import {Sheet,SheetContent,SheetClose,SheetTitle,SheetDescription,SheetTrigger} from '@/components/ui/sheet'
import {viewExam,manageExam} from './teacher-actions'
import {conflicts,problem,type Mode,type Item} from './model'

type View=Awaited<ReturnType<typeof viewExam>>
const status:Record<string,string>={none:'미응시',draft:'응시 중',submitted:'제출 완료',grading:'채점 중',graded:'채점 완료',failed:'채점 지연'}
const delivery:Record<string,string>={...blockedNotice,skipped:'미발송 · 대상 변경',none:'미발송',sending:'접수 확인 중',delivered:'전달 완료',accepted:'발송 접수',unknown:'발송 확인 필요',failed:'발송 실패',no_phone:'번호 확인'}
const field='min-h-12 text-base md:text-sm'
const primary='min-h-12 w-full'
const kind:Record<string,string>={word:'원본',antonym:'반의어',synonym:'유의어',derivative:'파생어',example:'예문 빈칸',example_choice:'예문 선택',example_meaning:'예문 뜻'}

export function OnlinePanel({id,onPublished}:{id:string;onPublished:()=>void}){
  const [open,setOpen]=useState(false)
  const [busy,setBusy]=useState(false)
  const [message,say]=useState('')
  const [unsaved,warn]=useState(false)
  const query=useQuery({queryKey:['online-vocabulary',id],queryFn:()=>viewExam(id),enabled:open,retry:false,refetchOnWindowFocus:false,gcTime:0})
  async function run(cmd:Parameters<typeof manageExam>[2]){
    if(!query.data||busy)return
    setBusy(true)
    say(cmd.op==='send'?'발송을 요청하고 있어요.':'시험 구성을 확인하고 있어요.')
    try{
      const result=await manageExam(id,query.data.paper?.revision??null,cmd)
      const next=await query.refetch()
      if(next.data?.paper?.revision!==query.data.paper?.revision)warn(false)
      if(next.data?.paper?.published_at)onPublished()
      say(result)
    }catch{say('완료 여부를 확인할 수 없어요. 새로고침한 뒤 다시 확인하세요.')}
    finally{setBusy(false)}
  }
  return <Sheet open={open} onOpenChange={async v=>{
    if(busy||(!v&&unsaved&&!await confirmAction('저장하지 않은 정답과 보기 수정 내용을 닫을까요?')))return
    warn(false);setOpen(v);say('')
  }}>
    <SheetTrigger asChild><Button variant="outline" className="min-h-12"><Smartphone/>온라인 시험</Button></SheetTrigger>
    <SheetContent showCloseButton={false} className="h-dvh w-full gap-0 sm:max-w-xl">
      <header className="flex items-center justify-between gap-2 border-b px-5 py-3">
        <div><SheetTitle className="text-lg">온라인 단어시험</SheetTitle>
          <SheetDescription className="break-all">{query.data?.title??'저장한 시험 구성'}</SheetDescription></div>
        <SheetClose className="grid size-12 shrink-0 place-items-center rounded-xl hover:bg-muted" disabled={busy} aria-label="닫기"><X size={20}/></SheetClose>
      </header>
      {message&&<p role="status" className="border-b bg-muted px-5 py-3 text-sm">{message}</p>}
      {query.isError?<div className="p-5">시험을 열 수 없어요. 담당 반과 온라인 시험 설정을 확인하세요.<Button variant="outline" onClick={()=>void query.refetch()}>다시 불러오기</Button></div>:
        query.data?<ExamEditor key={query.data.paper?.revision??'create'} view={query.data} busy={busy||query.isFetching} run={run} onEdit={()=>warn(true)} refresh={()=>void query.refetch()}/>:<ViewStatus loading className="p-5">불러오는 중…</ViewStatus>}
    </SheetContent>
  </Sheet>
}

function ExamEditor({view,busy,run,refresh,onEdit}:{view:View;busy:boolean;run:(cmd:Parameters<typeof manageExam>[2])=>Promise<void>;refresh:()=>void;onEdit:()=>void}){
  const p=view.paper
  const [mode,setMode]=useState<Mode>(p?.mode??'written')
  const [edit,setEdit]=useState(!p)
  const [items,setItems]=useState(p?.items??[])
  const [dirty,change]=useState(false)
  const [issuesOnly,setIssuesOnly]=useState(false)
  const [ok,agree]=useState(false)
  const [targets,setTargets]=useState<string[]>([])
  const [confirm,ask]=useState(false)
  const families=conflicts(items)
  const issues=items.flatMap((q,i)=>problem(q,mode)?[i]:[])
  const eligible=view.members.filter(m=>m.canSend)
  const update=(i:number,patch:Partial<Item>)=>{
    setItems(items.map((q,k)=>i===k?{...q,...patch}:q))
    change(true);agree(false);onEdit()
  }
  const content='min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain p-5'
  const footer='shrink-0 space-y-3 border-t bg-background p-4 pb-[max(1rem,env(safe-area-inset-bottom))]'
  return <fieldset disabled={busy} className="flex min-h-0 min-w-0 flex-1 flex-col text-sm">
    {p?.published_at?<><div className={content}>
      <div className="flex items-center justify-between"><strong>{mode==='choice'?'객관식':'주관식'} · {items.length}문제</strong>
        <Button variant="outline" className="min-h-11" onClick={()=>{setTargets([]);ask(false);refresh()}}>새로고침</Button></div>
      <p className="text-muted-foreground">{view.open?'학생 앱에 공개 중':'주차별 단어시험 응시 기간 밖입니다.'} · 제출 {view.members.filter(m=>!['none','draft'].includes(m.state)).length} / {view.members.length}명</p>
      <details><summary className="min-h-11 cursor-pointer font-semibold">공개한 문제와 정답 보기</summary>
        {items.map((q,i)=><div key={q.id} className="border-t py-3"><p>{i+1}. {q.prompt}</p><p className="text-muted-foreground">{q.options.join(' · ')}</p><strong>{q.answer}</strong> {q.why}</div>)}</details>
      <div className="flex items-center justify-between gap-2"><strong>알림톡 수신 학생</strong>
        <Button className="min-h-11" variant="ghost" disabled={!view.open||!view.delivery||confirm} onClick={()=>setTargets(targets.length?[]:eligible.slice(0,100).map(m=>m.id))}>{targets.length?'선택 해제':'발송 가능 전체 선택'}</Button></div>
      <div className="divide-y rounded-[20px] border px-4">
        {!view.members.length&&<p className="py-4">배정 가능한 학생이 없어요.</p>}
        {view.members.map(m=><div key={m.id} className="flex items-center gap-2 py-2">
          <label className="flex min-h-12 min-w-0 flex-1 items-center gap-3">
            <ChoiceInput type="checkbox" className="size-5 shrink-0 accent-primary" checked={targets.includes(m.id)} disabled={!view.delivery||!view.open||!m.canSend||confirm||targets.length>=100&&!targets.includes(m.id)}
              onChange={e=>setTargets(e.target.checked?[...targets,m.id]:targets.filter(x=>x!==m.id))}/>
            <span className="break-all font-medium">{m.name}<small className="block text-xs text-muted-foreground">{delivery[m.status]??m.status}</small></span>
          </label>
          {m.state==='failed'?<Button variant="outline" className="min-h-11" onClick={()=>void run({op:'retry',student:m.id})}>채점 재시도</Button>:
            <span className="tabular-nums">{m.score===undefined?status[m.state]:m.score+' / '+items.length+'개'}</span>}
        </div>)}
      </div>
    </div><div className={footer}>
      {!view.delivery?<p>알림톡 발송 설정 전입니다. 학생 앱에서 시험을 확인할 수 있어요.</p>:
        confirm?<><p>선택한 학생 {targets.length}명에게 ‘{view.title}’ 응시 링크를 보냅니다. 실제 발송 비용이 발생합니다.</p>
          <div className="flex gap-2"><Button variant="outline" className="min-h-12" onClick={()=>ask(false)}>취소</Button>
            <Button variant="action" className="min-h-12 flex-1" onClick={async()=>{await run({op:'send',targets});ask(false);setTargets([])}}>알림톡 발송 확정</Button></div></>:
        <Button className={primary} variant="action" disabled={!targets.length||!view.open} onClick={()=>ask(true)}>{targets.length}명 발송 대상 확인</Button>}
    </div></>:edit?<><div className={content}>
      {p&&<Button variant="ghost" className="min-h-11" onClick={()=>{setMode(p.mode);setEdit(false)}}><ChevronLeft/>검수로 돌아가기</Button>}
      <h3 className="text-lg font-bold">응시 방식</h3>
      <p className="text-muted-foreground">초안을 저장하면 공개 전까지 학생의 종이시험 자가채점은 보류됩니다.</p>
      {(['written','choice'] as const).map(m=><label key={m} className="flex cursor-pointer items-start gap-3 rounded-[20px] border p-4 has-checked:border-primary has-checked:bg-primary/5">
        <ChoiceInput type="radio" name="mode" className="mt-1 size-5 accent-primary" checked={mode===m} onChange={()=>setMode(m)}/>
        <span><strong>{m==='written'?'주관식 · 직접 입력':'객관식 · 5지선다'}</strong>
          <span className="mt-1 block leading-6 text-muted-foreground">{m==='written'?'기본 기준에서는 일치하는 정답을 바로 판정하고 나머지 뜻은 GPT가 채점해요. 직접 설정한 채점 기준도 반영돼요.':'기존 문제에 보기를 만들고 다른 모델이 정답을 가린 채 검수해요.'}</span></span>
      </label>)}
      <p className="break-keep leading-6 text-muted-foreground">저장한 순서와 예문을 유지해요. 예문 선택은 기존 2지선다를 사용하고 예문 빈칸은 영어로 답해요.</p>
      <p className="rounded-xl bg-muted p-4 leading-6">{view.ai?'예문 뜻 검토와 보기 생성·검수에 GPT 비용이 발생합니다. 지적된 문제는 한 번 더 수정하고 검수해요.':'GPT 설정이 필요합니다.'} {p&&'기존 초안을 교체합니다.'}</p>
      {p&&<Button variant="outline" className={primary} onClick={async ()=>{if(await confirmAction('온라인 초안을 삭제하고 종이시험으로 돌아갈까요?'))void run({op:'discard'})}}>온라인 초안 취소</Button>}
    </div><div className={footer}><Button variant="action" className={primary} disabled={!view.ai} onClick={()=>void run({op:'prepare',mode})}>{busy?'준비 중…':'시험지 만들고 검수하기'}</Button></div></>:
    <><div className={content}>
      <div className="flex items-center justify-between"><strong>{mode==='written'?'주관식':'객관식'} · {items.length}문제</strong><Button variant="outline" className="min-h-11" onClick={()=>setEdit(true)}>방식 변경</Button></div>
      {families.map(g=><p key={g[0]} className="rounded-xl bg-muted p-3">{g.join('·')}번의 어근이 비슷해요. 서로 힌트가 될 수 있습니다.</p>)}
      {!!issues.length&&<Button variant="outline" className="min-h-11" onClick={()=>setIssuesOnly(!issuesOnly)}>{issuesOnly?'전체 보기':'수정 필요 '+issues.length+'개만 보기'}</Button>}
      {items.map((q,i)=>issuesOnly&&!issues.includes(i)?null:<details key={q.id} open={issues.includes(i)||undefined} className="rounded-[20px] border p-4">
        <summary className="min-h-11 cursor-pointer break-words font-medium">{i+1}. {q.prompt}
          <span className="mt-1 block text-xs text-muted-foreground">{kind[q.source]} · {q.answer}</span></summary>
        {problem(q,mode)&&<p className="my-2 text-destructive">{problem(q,mode)}</p>}
        <div className="mt-3 grid gap-2">
          <p className="text-muted-foreground">원본 정답 · {q.original}</p>
          {q.options.length?q.options.map((v,j)=><div key={j} className="flex items-center gap-1">
            <label className="grid size-12 shrink-0 place-items-center"><ChoiceInput aria-label={(j+1)+'번을 정답으로 선택'} type="radio" name={'answer'+i} checked={v===q.answer} disabled={q.source==='example_choice'||q.source==='example'} onChange={()=>update(i,{answer:v})}/></label>
            <Input className={field} aria-label={(j+1)+'번 보기'} value={v} maxLength={120} readOnly={q.source==='example_choice'||q.source==='example'&&v===q.answer}
              onChange={e=>update(i,{options:q.options.map((o,k)=>k===j?e.target.value:o),answer:v===q.answer?e.target.value:q.answer})}/>
          </div>):<label>정답<Input value={q.answer} maxLength={120} className={field} readOnly={q.source==='example'} onChange={e=>update(i,{answer:e.target.value})}/></label>}
          <label>해설<Input className={field} value={q.why} maxLength={350} onChange={e=>update(i,{why:e.target.value})}/></label>
          {q.source!=='example_choice'&&(mode==='choice'||q.source==='example_meaning')&&<Button variant="outline" className="min-h-11" onClick={()=>void run({op:'review',items,redo:[i]})}>이 문항 재생성 · 전체 검수</Button>}
        </div>
      </details>)}
    </div><div className={footer}>
      {dirty||issues.length>0?<Button variant="action" className={primary} onClick={()=>void run({op:'review',items,redo:dirty?[]:issues})}>{dirty?'수정 저장 및 재검수':'지적 문항 재생성 및 검수'}</Button>:
        <><label className="flex min-h-11 items-center gap-3"><ChoiceInput type="checkbox" className="size-5 shrink-0 accent-primary" checked={ok} onChange={e=>agree(e.target.checked)}/>문항과 정답을 확인했습니다. 공개 후 구성은 고정됩니다.</label>
          <Button className={primary} variant="action" disabled={!ok} onClick={()=>void run({op:'publish',acceptFamilies:ok})}>학생 앱에 공개</Button></>}
    </div></>}
  </fieldset>
}
