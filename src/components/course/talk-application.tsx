'use client'

import {useState,useTransition} from 'react'
import {useRouter} from 'next/navigation'
import {NativeSelect} from '@/components/ui/native-select'
import {Button} from '@/components/ui/button'
import {confirmAction} from '@/components/ui/confirm-action'
import {toast} from '@/components/ui/feedback'
import {AlertMessage} from '@/components/ui/interaction'
import {channels,type Channel,type DispatchInfo} from '@/lib/notice-dashboard'
import {awaitingApplication,liveVersion} from '@/lib/talk-application'
import {isOperational} from '@/lib/operational-talk'
import {listItems} from '@/lib/talk-presets'
import type {Review,Version} from '@/lib/talk-review'
import {reviewTalk} from './review-actions'

function VersionText({id,version}:{id:Channel;version:Version}){
  const {copy}=version
  return <div className="grid min-w-0 gap-2">
    {copy.title&&<b>{copy.title}</b>}
    {copy.format==='list'&&!isOperational(id)&&listItems(id,copy.listLabels).map(([name,value])=>
      <p key={name}>{name} · {value}</p>)}
    <p className="whitespace-pre-wrap">{copy.content}</p>
    {copy.button&&<p>버튼 · {copy.button}</p>}
  </div>
}

type Props={id:Channel;info?:DispatchInfo;review?:Review;enabled:boolean}
export function TalkApplication({id,info,review,enabled}:Props){
  const router=useRouter()
  const [busy,start]=useTransition()
  const [error,setError]=useState('')
  const live=liveVersion(id,review)
  const [selected,setSelected]=useState('')
  const history=review?.history??[]
  const target=history.find(v=>v.id===selected)??history[0]
  const waiting=awaitingApplication(id,review)
  const label=(v:Version)=>v.n?'v'+v.n:'기존 발송본'
  async function restore(){
    if(!review||!target||!await confirmAction(channels[id][0]+' 문구를 '+label(target)+' 버전으로 되돌릴까요? 전체 수업의 다음 알림부터 사용해요.'))return
    start(async()=>{
      setError('')
      try{
        const issue=await reviewTalk(id,'restore',review.latest.n,target.copy,target.category,target.image,target.id)
        if(issue){setError(issue);return}
        setSelected('')
        toast.success('이전 승인본으로 되돌렸어요.')
        router.refresh()
      }catch{setError('문구를 되돌리지 못했어요. 다시 시도해 주세요.')}
    })
  }
  return <section className="grid min-w-0 gap-2 rounded-control bg-muted p-4 text-sm [overflow-wrap:anywhere]">
    <strong>{info?.paused?'발송 중지':info?.unavailable??(info?'발송 가능':'설정 확인 필요')} · {live?'적용본 '+label(live):info?.configured?'기존 발송본':'적용 전'}</strong>
    {live&&<details><summary className="min-h-11 cursor-pointer py-3">현재 발송 문구 보기</summary>
      <VersionText id={id} version={live}/></details>}
    {waiting?<AlertMessage>승인본을 확인하고 있어요. 적용 전까지 기존 설정을 유지하고 다음 조회 때 다시 확인해요.</AlertMessage>
      :<p>새 문구가 승인되면 다음 알림부터 자동으로 사용해요.</p>}
    {target&&<details className="min-w-0 border-t">
      <summary className="min-h-11 cursor-pointer py-3 font-semibold">이전 승인본으로 되돌리기</summary>
      <div className="grid min-w-0 gap-3">
        <NativeSelect aria-label="복구할 승인본" value={target.id} disabled={busy} onChange={e=>{setSelected(e.target.value);setError('')}}>
          {history.map(v=><option key={v.id} value={v.id}>{label(v)} · {v.copy.content.slice(0,32)}</option>)}
        </NativeSelect>
        <VersionText id={id} version={target}/>
        <Button size="lg" variant="outline" disabled={!enabled||busy||waiting} onClick={restore}>{busy?'확인 중…':label(target)+'로 되돌리기'}</Button>
        {!enabled&&<p>검수 연동을 확인해 주세요.</p>}
      </div>
    </details>}
    {error&&<AlertMessage>{error}</AlertMessage>}
  </section>
}
