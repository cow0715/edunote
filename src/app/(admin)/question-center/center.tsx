'use client'
import { ActionControl, AlertMessage } from '@/components/ui/interaction'
import { ViewStatus } from '@/components/ui/view-status'
import { Input as FieldInput } from '@/components/ui/input'
import { Textarea as FieldTextarea } from '@/components/ui/textarea'
import { NativeSelect } from '@/components/ui/native-select'

import {useQuery} from '@tanstack/react-query'
import {useEffect,useRef,useState} from 'react'
import {RefreshCw,ChevronDown} from 'lucide-react'
import {createClient} from '@/lib/supabase/client'
import {courseAction} from '@/app/course/actions'
import {PackageReview} from '@/components/course/package-review'
import {Inbox,useReplyDrafts} from '@/components/homepage/studio/inbox'
import type {DemoControls} from '@/components/homepage/studio/demo-types'
import '@/components/homepage/studio/management.css'
import {listQuestions,loadProblem} from './queries'
import {useSummary} from './badge'

type Row=Awaited<ReturnType<typeof listQuestions>>['rows'][number]
const control='min-h-11 rounded-lg border bg-background px-3 text-sm disabled:opacity-50'
function Problem({id}:{id:string}){
  const [open,setOpen]=useState(false)
  const result=useQuery({queryKey:['question-paper',id],queryFn:()=>loadProblem(id),enabled:open,gcTime:0,retry:1})
  return <details onToggle={e=>setOpen(e.currentTarget.open)}>
    <summary className="cursor-pointer py-3 font-semibold text-primary">문항과 해설 보기</summary>
    {open&&(result.isPending?'문항을 불러오는 중…':result.isError?<ActionControl type="button" onClick={()=>void result.refetch()}>불러오기 실패 · 다시 시도</ActionControl>:
      !result.data?'시험을 특정할 수 없습니다. 해당 주차의 시험을 확인해 주세요.':<>
        <p>정답 {result.data.answer}번</p>
        {result.data.review?<PackageReview {...result.data.review}/>:<ViewStatus>등록된 문항과 해설이 없습니다.</ViewStatus>}
      </>)}
  </details>
}

export function QuestionCenter({owner,classes,website,demo}:{owner:string;classes:{id:string;name:string}[];website:boolean;demo?:DemoControls}){
  const [db]=useState(()=>website&&!demo?createClient():null)
  const drafts=useReplyDrafts(db)
  const [tab,setTab]=useState('전체 미답변')
  const [classId,choose]=useState('')
  const [name,typeName]=useState('')
  const [search,filter]=useState('')
  const [page,move]=useState(0)
  const [texts,write]=useState<Record<string,string>>({})
  const [saving,save]=useState('')
  const [message,notify]=useState('')
  const done=tab==='답변 완료',course=tab!=='홈페이지 Q&A'
  const count=useSummary()
  const list=useQuery({queryKey:['teacher-questions',owner,classId,search,done,page],queryFn:()=>listQuestions(classId,search,done,page),enabled:course,gcTime:0,retry:1})
  const locked=!!saving||drafts.busy
  const dirty=Object.values(texts).some(Boolean)
  const previous=useRef(count.data)
  const {refetch}=list
  useEffect(()=>{
    if(!count.data||locked||dirty||drafts.entries.size)return
    const before=previous.current
    previous.current=count.data
    if(!before)return
    if(course&&!done&&before.course!==count.data.course)void refetch()
    if(website&&before.site!==count.data.site)drafts.refresh()
  },[count.data,locked,dirty,drafts,course,done,website,refetch])
  useEffect(()=>{
    if(!dirty)return
    function warn(e:BeforeUnloadEvent){e.preventDefault();e.returnValue=''}
    window.addEventListener('beforeunload',warn)
    return ()=>window.removeEventListener('beforeunload',warn)
  },[dirty])
  async function reply(row:Row){
    if(locked)return
    const body=texts[row.id]?.trim()
    if(!body)return
    save(row.id)
    notify('')
    const data=new FormData()
    for(const [key,value] of Object.entries({op:'review',activity:row.id,classId:row.classId,weekId:row.weekId,version:row.version,state:'confirmed',staff_note:body}))data.set(key,value)
    try{
      const result=await courseAction({ok:false,message:''},data)
      if(!result.ok){notify(result.message);return}
      write(prev=>({...prev,[row.id]:''}))
      notify('답변을 등록했습니다. 학생 앱에서 확인할 수 있습니다.')
      if(page&&list.data?.rows.length===1)move(page-1)
      else await list.refetch()
      void count.refetch()
    }catch{notify('등록 여부를 확인하지 못했습니다. 새로고침 후 확인해 주세요.')}
    finally{save('')}
  }
  return <div className="mx-auto max-w-4xl space-y-5 pb-14" onInput={()=>notify('')}>
    <header className="flex items-center justify-between gap-2">
      <h1 className="text-page font-bold tracking-tight">질문 관리</h1>
      <ActionControl className={control+' flex items-center gap-2'} disabled={locked||list.isFetching} onClick={()=>{void count.refetch();if(course)void list.refetch();drafts.refresh()}}><RefreshCw size={15}/>새로고침</ActionControl>
    </header>
    <nav aria-label="질문 분류" className="grid grid-cols-2 gap-1 rounded-[18px] bg-muted p-1 sm:flex">
      {['전체 미답변','수업 질문',...(website?['홈페이지 Q&A']:[]),'답변 완료'].map(label=>{
        const n=count.data&&(label==='전체 미답변'?count.data.course+(count.data.site??0):label==='수업 질문'?count.data.course:label==='홈페이지 Q&A'?count.data.site:null)
        return <ActionControl key={label} aria-pressed={tab===label} disabled={locked} className="min-h-11 flex-1 rounded-xl px-1 text-sm font-semibold text-muted-foreground aria-pressed:bg-background aria-pressed:text-foreground dark:aria-pressed:bg-accent" onClick={()=>{setTab(label);move(0);choose('');typeName('');filter('');notify('')}}>{label}{n!=null&&' '+n}</ActionControl>
      })}
    </nav>
    {count.isError&&<AlertMessage>미답변 건수를 확인하지 못했습니다.</AlertMessage>}
    {message&&<p role="status" className="text-sm font-medium">{message}</p>}
    {course&&<section aria-label="수업 질문" className="space-y-3">
      <h2 className="text-lg font-bold">수업 질문 {list.data&&<span className="text-sm font-medium text-muted-foreground">{done?'답변 완료':'미답변'} {list.data.total}건</span>}</h2>
      <form className="flex flex-wrap gap-2" onSubmit={e=>{e.preventDefault();filter(name.trim());move(0)}}>
        <NativeSelect disabled={locked} className={control+' max-w-full'} aria-label="수업 반" value={classId} onChange={e=>{choose(e.target.value);move(0)}}>
          <option value="">전체 반</option>{classes.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}
        </NativeSelect>
        <FieldInput disabled={locked} className={control+' min-w-28 flex-1'} type="search" aria-label="학생 이름" placeholder="학생 이름" maxLength={80} value={name} onChange={e=>{typeName(e.target.value);if(!e.target.value){filter('');move(0)}}}/>
        <ActionControl disabled={locked} className={control}>검색</ActionControl>
      </form>
      {list.isError?<AlertMessage>수업 질문을 불러오지 못했습니다. 새로고침해 주세요.</AlertMessage>:list.isPending?<ViewStatus loading>질문을 불러오는 중…</ViewStatus>:
        <div className="divide-y rounded-xl border bg-card">
          {!list.data.rows.length&&<p className="p-5 text-sm text-muted-foreground">{search||classId?'조건에 맞는 질문이 없습니다.':done?'답변 완료한 질문이 없습니다.':'미답변 수업 질문이 없습니다.'}</p>}
          {list.data.rows.map(row=><details key={row.id} className="group p-4 [overflow-wrap:anywhere]">
            <summary className="flex cursor-pointer items-center justify-between gap-3">
              <span className="grid min-w-0 gap-1"><span className="text-sm text-muted-foreground">{classes.find(c=>c.id===row.classId)?.name} · {row.week}주차 · {row.student} · {new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Seoul'}).format(new Date(row.version))}</span>
                <span className="line-clamp-2 whitespace-pre-wrap font-semibold group-open:line-clamp-none">{row.title}</span></span>
              <ChevronDown size={18} className="shrink-0 group-open:rotate-180"/>
            </summary>
            {/^\[.+ · \d+번\] /.test(row.title)&&<Problem id={row.id}/>}
            {done?<div className="mt-3 whitespace-pre-wrap rounded-lg bg-muted p-3">{row.answer}</div>:
              <form className="mt-4 space-y-2" onSubmit={e=>{e.preventDefault();void reply(row)}}>
                <label className="block text-sm font-medium">학생에게 보낼 답변<FieldTextarea className="mt-2 block w-full rounded-lg border bg-background p-3 text-base" disabled={locked} required rows={4} maxLength={3000} value={texts[row.id]??''} onChange={e=>write({...texts,[row.id]:e.target.value})}/></label>
                <div className="flex flex-wrap items-center justify-between gap-2"><span className="text-xs text-muted-foreground">학생 앱에 표시 · 알림은 알림 관리 설정에 따릅니다.</span>
                  <ActionControl treatment="primary" disabled={locked||!texts[row.id]?.trim()} className="min-h-11 rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground disabled:opacity-50">{saving===row.id?'등록 중…':'답변 등록'}</ActionControl></div>
              </form>}
          </details>)}
        </div>}
      {(page>0||(list.data?.total??0)>15)&&<div className="flex items-center justify-center gap-3">
        <ActionControl className={control} disabled={locked||!page} onClick={()=>move(page-1)}>이전</ActionControl>{page+1}
        <ActionControl className={control} disabled={locked||(page+1)*15>=(list.data?.total??0)} onClick={()=>move(page+1)}>다음</ActionControl></div>}
    </section>}
    {website&&tab!=='수업 질문'&&<div className="hm border-t pt-5" inert={!!saving}>
      <Inbox key={tab} db={db} demo={demo} drafts={drafts} center={done?'done':course?'pending':'all'}/>
    </div>}
  </div>
}
