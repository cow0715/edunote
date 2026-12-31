'use client'

import {useRef,useState,useTransition} from 'react'
import {TalkApplication} from './talk-application'
import {Button} from '@/components/ui/button'
import {Textarea} from '@/components/ui/textarea'
import {AlertMessage} from '@/components/ui/interaction'
import {confirmAction} from '@/components/ui/confirm-action'
import {toast} from '@/components/ui/feedback'
import {channels,type DispatchInfo} from '@/lib/notice-dashboard'
import {messageCopy,operational,sampleValues,type OperationalKey,type MessageDraft} from '@/lib/operational-talk'
import {talkSample} from '@/lib/talk-presets'
import {ReviewStatus} from './review-status'
import {type Review} from '@/lib/talk-review'
import {ReviewPanel} from './review-panel'
import {saveMessageDraft} from './review-actions'

type Props={
  id:OperationalKey;info?:DispatchInfo;draft?:MessageDraft;review?:Review
  readable:boolean;enabled:boolean;onDirty:(value:boolean)=>void
}
export function OperationalMessage({id,info,draft,review,readable,enabled,onDirty}:Props){
  const input=useRef<HTMLTextAreaElement>(null)
  const [busy,start]=useTransition()
  const [error,setError]=useState('')
  const latest=review?.latest
  const initial=latest?.copy??messageCopy(id)
  const [saved,setSaved]=useState(draft??{content:initial.content,button:initial.button,category:latest?.category??''})
  const [form,setForm]=useState(saved)
  const dirty=form.content!==saved.content||form.button!==saved.button
  const copy=messageCopy(id,form.content)
  function change(delta:Partial<MessageDraft>){
    const next={...form,...delta}
    setForm(next)
    onDirty(next.content!==saved.content||next.button!==saved.button)
  }
  function insert(field:string){
    const el=input.current
    if(!el)return
    const token='#{'+field+'}'
    const pos=el.selectionStart
    const content=form.content.slice(0,pos)+token+form.content.slice(el.selectionEnd)
    if(content.length>1000){toast.error('본문은 1,000자까지 입력할 수 있어요.');return}
    change({content})
    requestAnimationFrame(()=>{el.focus();el.setSelectionRange(pos+token.length,pos+token.length)})
  }
  function save(){
    start(async()=>{
      setError('')
      try{
        await saveMessageDraft(id,form)
        setSaved(form)
        onDirty(false)
        toast.success('초안을 저장했어요.')
      }catch{setError('초안을 저장하지 못했어요. 다시 시도해 주세요.')}
    })
  }
  return <div className="grid min-w-0 items-start gap-4 break-keep [overflow-wrap:anywhere] lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
    <section className="grid min-w-0 gap-4 rounded-panel bg-card p-5 sm:p-6">
      <div>
        <p className="mb-1 flex flex-wrap items-center gap-2 text-sm font-medium text-muted-foreground">전체 수업 <ReviewStatus id={id} review={review}/></p>
        <h2 className="text-xl font-bold">{channels[id][0]}</h2>
        <p className="mt-1 text-sm text-muted-foreground">{channels[id][1]}</p>
      </div>
      <TalkApplication id={id} info={info} enabled={enabled} review={review}/>
      {error&&<AlertMessage>{error}</AlertMessage>}
      <fieldset disabled={busy} className="grid min-w-0 gap-3">
        {form.content!==operational[id].body&&<Button className="min-h-11 justify-self-start" variant="outline" onClick={async()=>{
          if(!dirty||await confirmAction('편집 중인 본문을 추천 문구로 바꾸시겠습니까?'))change({content:operational[id].body})
        }}>추천 시안 복원</Button>}
        <label className="grid gap-2 font-semibold">메시지 본문
          <Textarea ref={input} className="min-h-40 font-normal leading-6" maxLength={1000} value={form.content} onChange={e=>change({content:e.target.value})}/>
        </label>
        <div className="flex justify-between text-sm text-muted-foreground"><span>{id==='answer'?'학생 이름 없이 작성해 주세요.':'눌러서 변수 넣기'}</span><span>{form.content.length} / 1,000</span></div>
        <div className="flex flex-wrap gap-2">{operational[id].fields.map(f=><Button key={f} className="min-h-11" variant="secondary" onClick={()=>insert(f)}>{f}</Button>)}</div>
        <div className="flex flex-wrap justify-end gap-2">
          {latest&&<Button variant="ghost" onClick={async()=>{
            if(!dirty||await confirmAction('수정 중인 초안을 등록 문구로 바꿀까요?'))change({content:latest.copy.content,button:latest.copy.button,category:latest.category})
          }}>등록 문구 불러오기</Button>}
          <Button variant="outline" disabled={!dirty||!readable} onClick={save}>{busy?'처리 중…':'초안 저장'}</Button>
        </div>
      </fieldset>
    </section>
    <section className="grid min-w-0 gap-3 rounded-panel bg-card p-5 sm:p-6 lg:col-start-1 lg:row-start-2">
      <ReviewPanel id={id} readable={readable} enabled={enabled&&!busy} review={review} selected={form.category}
        onSelect={category=>setForm(prev=>({...prev,category}))} copy={copy} saved={messageCopy(id,saved.content)} legacy=""/>
    </section>
    <aside className="grid min-w-0 gap-4 rounded-panel bg-card p-5 max-lg:row-start-2 lg:col-start-2 lg:row-start-1 lg:row-span-2 lg:sticky lg:top-4">
      <h3 className="text-lg font-bold">미리보기</h3>
      <div className="grid gap-4 rounded-control bg-muted p-4 text-[15px] leading-6">
        <p className="whitespace-pre-wrap">{talkSample(copy.content,sampleValues)||'본문을 입력해 주세요.'}</p>
        {copy.button&&<span className="rounded-control bg-card p-3 text-center font-medium">{copy.button}</span>}
      </div>
      <p className="text-sm text-muted-foreground">예시 정보로 채운 초안이에요. 실제 발송되지 않아요.</p>
    </aside>
  </div>
}
