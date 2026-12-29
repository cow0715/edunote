'use client'
import { ActionControl } from '@/components/ui/interaction'
import { confirmAction } from '@/components/ui/confirm-action'
import { NativeSelect } from '@/components/ui/native-select'
import {useEffect,useState,useTransition,type Dispatch,type SetStateAction} from 'react'
import {useRouter} from 'next/navigation'
import {toast} from '@/components/ui/feedback'

import {Button} from '@/components/ui/button'
import {Input} from '@/components/ui/input'
import {inspectionIssues} from '@/lib/talk-inspection'
import {preflight} from '@/lib/notice-planning'
import {states,type Reviews,type Review,type Version} from '@/lib/talk-review'
import type {TalkKey} from '@/lib/talk-presets'
import {uploadBanner,reviewOptions,reviewTalk} from './review-actions'

export function ReviewSync({reviews}:{reviews:Reviews}){
  const router=useRouter()
  useEffect(()=>{
    let stopped=false,busy=false
    const keys=(Object.keys(reviews) as TalkKey[]).filter(k=>['PENDING','INSPECTING'].includes(reviews[k]!.latest.status))
    if(!keys.length)return
    async function sync(){
      if(document.hidden||busy||stopped)return
      busy=true
      let updated=false
      try{
        for(const key of keys){
          if(stopped||document.hidden)break
          const v=reviews[key]!.latest
          const result=await reviewTalk(key,'refresh',v.n,v.copy,v.category,v.image)
          if(!result)updated=true
        }
      }catch{toast.error('검수 조회를 다음 주기에 다시 시도합니다.')}
      finally{busy=false}
      if(updated&&!stopped)router.refresh()
    }
    const timer=setInterval(sync,60000)
    document.addEventListener('visibilitychange',sync)
    return ()=>{stopped=true;clearInterval(timer);document.removeEventListener('visibilitychange',sync)}
  },[reviews,router])
  return null
}

type Options=Awaited<ReturnType<typeof reviewOptions>>
const examples=['수업 안내','학습 결과','출결 안내'].map((name,i)=>({name:name+' (예시)',code:'demo'+i}))
export function ReviewPanel({id,selected,onSelect,onAsset,readable,review,enabled,copy,saved,legacy}:{id:TalkKey,selected?:string,onSelect:(code:string)=>void,onAsset:Dispatch<SetStateAction<Partial<Record<TalkKey,string>>>>,readable:boolean,review?:Review,enabled:boolean,copy:Version['copy'],saved:Version['copy'],legacy:string}){
  const latest=review?.latest
  const [demo,setDemo]=useState('')
  const category=demo||selected||latest?.category||''
  const [options,setOptions]=useState<Options>()
  const [reload,setReload]=useState(0)
  useEffect(()=>{
    let active=true
    reviewOptions(id).then(data=>{
      if(!active)return
      setOptions(data)
      onAsset(prev=>({...prev,[id]:data.asset?.src}))
    }).catch(()=>{if(active)toast.error('이미지와 카테고리를 불러오지 못했어요.')})
    return ()=>{active=false}
  },[id,onAsset,reload])
  const image=options?.asset?.id??''
  const list=options?.categories.length?options.categories:options?.online?[]:examples
  const [pending,start]=useTransition()
  const [templateId,setTemplateId]=useState('')
  const router=useRouter()
  const dirty=JSON.stringify(saved)!==JSON.stringify(copy)
  const same=latest&&latest.origin===options?.origin&&latest.channel===options?.channel&&Object.entries(copy).every(([k,v])=>JSON.stringify(latest.copy[k as keyof typeof copy])===JSON.stringify(v))&&Object.keys(copy).length===Object.keys(latest.copy).length
  const active=latest&&['PENDING','INSPECTING','creating'].includes(latest.status)
  const asset=copy.format==='image'?image:''
  const problems=preflight(id,copy,category,!!options?.asset?.src,!!options?.hasOrigin)
  problems.push(...inspectionIssues(id,copy,options?.origin))
  if(options?.categories.length&&category&&!options.categories.some(c=>c.code===category))problems.push('카테고리를 다시 선택하세요.')
  if(dirty)problems.push('변경한 문구를 저장하세요.')
  async function run(action:'submit'|'refresh'|'retry'){
    if(action==='submit'&&problems.length)return
    if(action==='submit'&&copy.format==='image'&&!asset&&!await confirmAction('저장한 이미지를 SOLAPI에 업로드할까요?'))return
    if(action!=='refresh'&&!await confirmAction(action==='submit'?'저장한 공통 문구를 SOLAPI에 등록하고 카카오 검수를 요청할까요?':'등록된 버전의 검수를 요청할까요?'))return
    start(async()=>{
      try{
        let fileId=asset
        if(action==='submit'&&problems.length)return
    if(action==='submit'&&copy.format==='image'&&!fileId){
          const next=await uploadBanner(id,options?.asset?.src??'')
          if(!next){toast.error('이미지 업로드 실패 · 검수 요청을 중단했습니다.');return}
          setOptions(prev=>prev&&({...prev,asset:next}))
          fileId=next.id
        }
        const err=await reviewTalk(id,action,latest?.n??0,copy,category,fileId)
        if(err)toast.error(err)
        else toast.success('검수 상태를 갱신했어요.')
      }catch{toast.error('처리 결과를 확인해 주세요.')}
      router.refresh()
    })
  }
  return <section className="grid min-w-0 gap-3 rounded-2xl border p-4 text-sm">
    <h3 className="font-semibold">카카오 검수 · {latest?'v'+latest.n+' '+states[latest.status]:'초안'}</h3>
    <p className="text-xs text-muted-foreground">설정 저장은 에듀노트에만 반영됩니다. {enabled?'검수 요청 후 자동으로 상태를 조회합니다.':'외부 등록과 검수 요청은 잠겨 있습니다.'}</p>
    {copy.url==='#{이동경로}'&&options?.origin&&<p className="break-all text-xs text-muted-foreground">버튼 주소 · {options.origin}/{'#{이동경로}'}</p>}
    {review?.approved?<details><summary className="cursor-pointer break-all">승인본 v{review.approved.n} · {review.approved.id}</summary><p className="mt-2 whitespace-pre-wrap break-words">{review.approved.copy.content}</p></details>:legacy&&<p>기존 ID · {legacy} (승인 미확인)</p>}
    {latest&&latest.status!=='APPROVED'&&<details><summary className="cursor-pointer">등록 문구 확인 · {latest.id||'SOLAPI 확인 필요'}</summary><p className="whitespace-pre-wrap break-words">{latest.copy.content}</p></details>}
    {latest?.reason&&<p role="status" className="break-words text-destructive">{latest.reason}</p>}
    {dirty?<p>변경한 문구를 먼저 저장하세요.</p>:latest&&!same&&<p>수정한 문구는 새 초안입니다.</p>}
    {active&&latest.id&&<p className="text-xs text-muted-foreground">{readable?'이 화면이 열려 있으면 1분마다 자동 조회합니다.':'자동 조회를 위해 SOLAPI 연결이 필요합니다.'}</p>}
    {!latest&&readable&&(id==='invite'||id==='guardian')&&<form className="flex flex-wrap items-end gap-2" onSubmit={event=>{
      event.preventDefault()
      start(async()=>{
        try{
          const error=await reviewTalk(id,'import',0,copy,'','',templateId.trim())
          if(error)toast.error(error)
          else {setTemplateId('');router.refresh()}
        }catch{toast.error('등록된 템플릿을 연결하지 못했어요.')}
      })
    }}>
      <label className="grid gap-1">SOLAPI 템플릿 코드<Input value={templateId} maxLength={100} onChange={event=>setTemplateId(event.target.value)}/></label>
      <Button type="submit" variant="outline" disabled={pending||!templateId.trim()}>기존 검수본 연결</Button>
    </form>}
    {active?<div className="flex flex-wrap gap-2">
      {latest.id&&<Button variant="outline" disabled={!readable||pending} onClick={()=>run('refresh')}>상태 조회</Button>}
      {latest.status==='PENDING'&&<Button disabled={!enabled||pending} onClick={()=>run('retry')}>등록본 검수 요청</Button>}
    </div>:<div className="grid min-w-0 gap-3">
        <label className="grid gap-1 font-medium">카테고리
          <NativeSelect className="min-h-11 min-w-0 rounded-xl border bg-background px-3" disabled={!options||pending} value={category} onChange={e=>options?.categories.length?onSelect(e.target.value):setDemo(e.target.value)}>
            <option value="">{options?'목록에서 선택':'불러오는 중…'}</option>
            {list.map(item=><option key={item.code} value={item.code}>{item.name}</option>)}
          </NativeSelect>
        </label>
        {!options?.categories.length&&<p className="text-xs text-muted-foreground">{options?.online?'목록 조회 실패 · API 권한과 허용 IP를 확인하세요.':'연동 전 예시 목록입니다. 실제 검수에 사용되지 않습니다.'} <ActionControl className="min-h-11 underline" type="button" onClick={()=>setReload(v=>v+1)}>다시 조회</ActionControl></p>}
        <div className="rounded-xl bg-muted p-3 text-sm" role="status">
          <b>검수 전 자동 점검 · {!options?'확인 중':problems.length?problems.length+'건 확인 필요':'기본 항목 통과'}</b>
          {options&&<ul className="mt-1 list-disc space-y-1 pl-4">{problems.map(issue=><li key={issue}>{issue}</li>)}</ul>}
          <p className="mt-2 text-xs text-muted-foreground">문구·변수·버튼·이미지·카테고리 기준입니다. 최종 승인은 카카오가 결정합니다.</p>
        </div>
        <Button disabled={!options||!!problems.length||!enabled||pending||dirty||!/^\d{6}$/.test(category)||(copy.format==='image'&&!options?.asset?.src)||!!(same&&latest?.status==='APPROVED'&&category===latest.category&&asset===latest.image)} onClick={()=>run('submit')}>v{(latest?.n??0)+1} 등록 및 검수 요청</Button>
    </div>}
  </section>
}
