'use client'
import { ActionControl, AlertMessage } from '@/components/ui/interaction'
import { confirmAction } from '@/components/ui/confirm-action'
import { NativeSelect } from '@/components/ui/native-select'
import {useEffect,useState,useTransition,type Dispatch,type SetStateAction} from 'react'
import {useRouter} from 'next/navigation'
import {toast} from '@/components/ui/feedback'

import {Button} from '@/components/ui/button'
import {isOperational,messageIssues} from '@/lib/operational-talk'
import {isCourseMessage,needsReviewSync} from '@/lib/talk-application'
import {inspectionIssues} from '@/lib/talk-inspection'
import {preflight} from '@/lib/notice-planning'
import {states,type ReviewKey,type Reviews,type Review,type Version} from '@/lib/talk-review'
import type {TalkKey} from '@/lib/talk-presets'
import {ReviewStatus} from './review-status'
import {existingTemplates,uploadBanner,reviewOptions,reviewTalk} from './review-actions'

export function ReviewSync({reviews}:{reviews:Reviews}){
  const router=useRouter()
  useEffect(()=>{
    let stopped=false,busy=false
    const keys=(Object.keys(reviews) as ReviewKey[]).filter(k=>
      isOperational(k)||isCourseMessage(k)?needsReviewSync(k,reviews[k]!):['PENDING','INSPECTING'].includes(reviews[k]!.latest.status))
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
          if(!result||result.includes('새로고침'))updated=true
          else if(!stopped)toast.error(result)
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
export function ReviewPanel({id,selected,onSelect,onAsset,readable,review,enabled,copy,saved,legacy}:{id:ReviewKey,selected?:string,onSelect:(code:string)=>void,onAsset?:Dispatch<SetStateAction<Partial<Record<TalkKey,string>>>>,readable:boolean,review?:Review,enabled:boolean,copy:Version['copy'],saved:Version['copy'],legacy:string}){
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
      if(!isOperational(id))onAsset?.(prev=>({...prev,[id]:data.asset?.src}))
    }).catch(()=>{if(active)setOptions({online:true,categories:[],asset:null,origin:'',hasOrigin:false,channel:undefined})})
    return ()=>{active=false}
  },[id,onAsset,reload])
  const image=options?.asset?.id??''
  const list=options?.categories.length?options.categories:!options||options.online?[]:examples
  const [pending,start]=useTransition()
  const [choices,setChoices]=useState<Awaited<ReturnType<typeof existingTemplates>>>()
  const [error,setError]=useState('')
  const [templateId,setTemplateId]=useState('')
  const router=useRouter()
  const dirty=JSON.stringify(saved)!==JSON.stringify(copy)
  const same=latest&&latest.origin===options?.origin&&latest.channel===options?.channel&&Object.entries(copy).every(([k,v])=>JSON.stringify(latest.copy[k as keyof typeof copy])===JSON.stringify(v))&&Object.keys(copy).length===Object.keys(latest.copy).length
  const active=latest&&['PENDING','INSPECTING','creating'].includes(latest.status)
  const asset=copy.format==='image'?image:''
  const problems=isOperational(id)?messageIssues(id,copy,category):preflight(id,copy,category,!!options?.asset?.src,!!options?.hasOrigin)
  if(!isOperational(id))problems.push(...inspectionIssues(id,copy,options?.origin))
  if(options?.categories.length&&category&&!options.categories.some(c=>c.code===category))problems.push('카테고리를 다시 선택하세요.')
  if(dirty)problems.push('변경한 문구를 저장하세요.')
  async function run(action:'submit'|'refresh'|'retry'){
    if(action==='submit'&&problems.length)return
    if(action==='submit'&&copy.format==='image'&&!asset&&!await confirmAction('저장한 이미지를 SOLAPI에 업로드할까요?'))return
    const question=action==='submit'?'저장한 공통 문구를 등록하고 카카오 검수를 요청할까요?':'등록된 버전의 검수를 요청할까요?'
    const automatic=isOperational(id)||isCourseMessage(id)
    if(action!=='refresh'&&!await confirmAction(question+(automatic?' 승인되면 전체 수업에 자동으로 적용돼요.':'')))return
    start(async()=>{
      try{
        setError('')
        let fileId=asset
        if(action==='submit'&&problems.length)return
        if(!isOperational(id)&&action==='submit'&&copy.format==='image'&&!fileId){
          const next=await uploadBanner(id,options?.asset?.src??'')
          if(!next){toast.error('이미지 업로드 실패 · 검수 요청을 중단했습니다.');return}
          setOptions(prev=>prev&&({...prev,asset:next}))
          fileId=next.id
        }
        const err=await reviewTalk(id,action,latest?.n??0,copy,category,fileId)
        if(err){setError(err);toast.error(err)}
        else toast.success('검수 상태를 갱신했어요.')
      }catch{setError('처리 결과를 확인해 주세요.')}
      router.refresh()
    })
  }
  return <section className="grid min-w-0 gap-3 border-t pt-5 text-sm">
    <h3 className="flex flex-wrap items-center gap-2 text-lg font-bold">카카오 검수{latest&&' · v'+latest.n} <ReviewStatus id={id} review={review}/></h3>
    <p className="text-sm text-muted-foreground">설정 저장은 에듀노트에만 반영됩니다. {enabled?'검수 요청 후 자동으로 상태를 조회합니다.':'외부 등록과 검수 요청은 잠겨 있습니다.'}</p>
    {copy.url==='#{이동경로}'&&options?.origin&&<p className="break-all text-sm text-muted-foreground">버튼 주소 · {options.origin}/{'#{이동경로}'}</p>}
    {review?.approved?<details><summary className="min-h-11 cursor-pointer py-2 break-all">승인본 v{review.approved.n} 보기</summary><p className="mt-2 whitespace-pre-wrap break-words">{review.approved.copy.content}</p></details>:legacy&&<p>기존 ID · {legacy} (승인 미확인)</p>}
    {latest&&latest.status!=='APPROVED'&&<details><summary className="min-h-11 cursor-pointer py-2">등록 문구 확인 · v{latest.n}</summary><p className="whitespace-pre-wrap break-words">{latest.copy.content}</p></details>}
    {latest?.reason&&<p role="status" className="break-words text-destructive">{latest.reason}</p>}
    {dirty?<p>변경한 문구를 먼저 저장하세요.</p>:latest&&!same&&<p>수정한 문구는 새 초안입니다.</p>}
    {active&&latest.id&&<p className="text-sm text-muted-foreground">{readable?(isOperational(id)||isCourseMessage(id)?'이 화면에서는 1분마다, 화면을 닫으면 약 30분마다 확인해요.':'이 화면이 열려 있으면 1분마다 자동 조회합니다.'):'자동 조회를 위해 SOLAPI 연결이 필요합니다.'}</p>}
    {error&&<AlertMessage>{error}</AlertMessage>}
    {(!latest||latest.status==='creating')&&readable&&(isOperational(id)||id==='invite'||id==='guardian')&&<div className="grid min-w-0 gap-2">
      <Button variant="outline" disabled={pending} onClick={()=>start(async()=>{
        setError('');setTemplateId('')
        try{setChoices(await existingTemplates(id))}
        catch{setError('채널 목록을 불러오지 못했어요. 다시 시도해 주세요.')}
      })}>{choices?'목록 다시 조회':'솔라피에서 기존 문구 찾기'}</Button>
      {choices?.length===0&&<p role="status">이 알림의 변수와 버튼에 맞는 기본형 문구가 없어요.</p>}
      {!!choices?.length&&<NativeSelect aria-label="기존 검수본" className="min-h-11 w-full min-w-0" value={templateId} disabled={pending} onChange={e=>setTemplateId(e.target.value)}>
        <option value="">문구 선택</option>
        {choices.map(t=><option key={t.id} value={t.id}>{states[t.status]} · {t.copy.content.slice(0,36)} · {t.id.slice(-6)}</option>)}
      </NativeSelect>}
      {choices?.filter(t=>t.id===templateId).map(t=><div key={t.id} className="grid gap-3 rounded-control bg-muted p-4">
        <p className="whitespace-pre-wrap break-words">{t.copy.content}</p>
        {t.copy.button&&<p className="break-all">{t.copy.button} · {t.copy.url}</p>}
        <Button disabled={pending} onClick={async()=>{
          if(!await confirmAction('이 검수본을 연결할까요? 이미 승인됐다면 바로 적용되고, 검수 중이면 승인 후 자동으로 적용돼요.'))return
          start(async()=>{
            setError('')
            try{
              const issue=await reviewTalk(id,'import',latest?.n??0,t.copy,'','',templateId)
              if(issue)setError(issue)
              else {toast.success('검수본을 연결했어요.');router.refresh()}
            }catch{setError('연결에 실패했어요. 다시 시도해 주세요.')}
          })
        }}>이 검수본 연결</Button>
      </div>)}
    </div>}
    {active?<div className="flex flex-wrap gap-2">
      {latest.id&&<Button variant="outline" disabled={!readable||pending} onClick={()=>run('refresh')}>상태 조회</Button>}
      {latest.status==='PENDING'&&<Button disabled={!enabled||pending} onClick={()=>run('retry')}>등록본 검수 요청</Button>}
    </div>:<div className="grid min-w-0 gap-3">
        <label className="grid min-w-0 gap-1 font-medium">카테고리
          <NativeSelect className="min-h-11 min-w-0 rounded-xl border bg-background px-3" disabled={!options||pending} value={category} onChange={e=>options?.categories.length?onSelect(e.target.value):setDemo(e.target.value)}>
            <option value="">{options?'목록에서 선택':'불러오는 중…'}</option>
            {list.map(item=><option key={item.code} value={item.code}>{item.name}</option>)}
          </NativeSelect>
        </label>
        {options&&!options.categories.length&&<p className="text-sm text-muted-foreground">{options?.online?'목록 조회 실패 · API 권한과 허용 IP를 확인하세요.':'연동 전 예시 목록입니다. 실제 검수에 사용되지 않습니다.'} <ActionControl className="min-h-11 underline" type="button" onClick={()=>setReload(v=>v+1)}>다시 조회</ActionControl></p>}
        <div className="rounded-xl bg-muted p-3 text-sm" role="status">
          <b>검수 전 자동 점검 · {!options?'확인 중':problems.length?problems.length+'건 확인 필요':'기본 항목 통과'}</b>
          {options&&<ul className="mt-1 list-disc space-y-1 pl-4">{problems.map(issue=><li key={issue}>{issue}</li>)}</ul>}
          <p className="mt-2 text-sm text-muted-foreground">문구·변수·버튼·이미지·카테고리 기준입니다. 최종 승인은 카카오가 결정합니다.</p>
        </div>
        <Button size="lg" disabled={!options?.categories.length||!!problems.length||!enabled||pending||dirty||!/^\d{6}$/.test(category)||(copy.format==='image'&&!options?.asset?.src)||!!(same&&latest?.status==='APPROVED'&&category===latest.category&&asset===latest.image)} onClick={()=>run('submit')}>{pending?'처리 중…':latest?.status==='REJECTED'?'수정본 검수 요청':'카카오 검수 요청'}</Button>
    </div>}
  </section>
}
