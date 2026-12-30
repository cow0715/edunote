'use client'

import { ActionControl, AlertMessage } from '@/components/ui/interaction'
import { useLayoutEffect, useRef, useState, type ChangeEvent } from 'react'
import { Camera, ChevronDown } from 'lucide-react'
import { FileUpload } from '@/components/ui/file-upload'
import { compressImageForUpload } from '@/lib/image-compress'
import { ActionForm, useAnswerReady } from './action-form'

import { PaperAnswer, choiceOf, paperPart, type PaperItem } from './paper-answer'

const PAGE_SIZE = 10
type Answers = Record<string,string>
type Props = { fields:Record<string,string>; items:PaperItem[]; studentId?:string }

function normalizeAnswers(items:PaperItem[], raw:Answers) {
  const result:Answers={}
  for(const item of items){
    const value=raw[item.id]
    if(typeof value!=='string' || !value.trim() || value.length>200)continue
    const choice=choiceOf(item)
    const answer=choice ? choice.options.find(word=>word.toLowerCase()===value.trim().toLowerCase()) : value
    if(answer)result[item.id]=answer
  }
  return result
}

export function VocabPaper(props:Props){
  if(!useAnswerReady())return <p>답안 준비 중…</p>
  const key=['paper',props.studentId,props.fields.testId,props.items.map(i=>i.id).join(',')].join(':')
  return <Editor key={key} {...props} storageKey={key}/>
}

function Editor({fields,items,storageKey}:Props & {storageKey:string}){
  const [answers,setAnswers]=useState<Answers|null>(()=>{
    try{
      const draft=sessionStorage.getItem(storageKey)
      return draft ? normalizeAnswers(items,JSON.parse(draft)) : null
    }catch{return null}
  })
  const [notice,setNotice]=useState(answers?'이 탭에 임시 저장한 답안을 불러왔어요.':'')
  const [photoEndMissing,setPhotoEndMissing]=useState(false)
  const [storageFailed,setStorageFailed]=useState(false)
  const [page,setPage]=useState(0)
  const pages=Math.ceil(items.length/PAGE_SIZE)
  const start=page*PAGE_SIZE
  const visible=items.slice(start,start+PAGE_SIZE)
  const lastPage=page===pages-1
  const navigation=useRef<HTMLDivElement>(null)
  const pendingFocus=useRef<PaperItem|null>(null)
  const [replacement,setReplacement]=useState<Answers|null>(null)
  const rows=useRef(new Map<string,HTMLDivElement>())
  const review=useRef<HTMLButtonElement>(null)
  const lastBlank=useRef(-1)
  const last=items[items.length-1]
  function update(next:Answers,fromPhoto=false){
    if(fromPhoto || next[last.id]?.trim())setPhotoEndMissing(!next[last.id]?.trim())
    setAnswers(next)
    try{sessionStorage.setItem(storageKey,JSON.stringify(next));setStorageFailed(false)}
    catch{setStorageFailed(true)}
  }
  function focusItem(item?:PaperItem){
    const row=item && rows.current.get(item.id)
    const target=row?.querySelector<HTMLElement>('input,button') ?? review.current
    target?.focus({preventScroll:true})
    target?.scrollIntoView?.({block:'center'})
  }
  const [reading,setReading]=useState(false)
  const [error,setError]=useState('')
  const [confirm,setConfirm]=useState(false)
  const [saved,setSaved]=useState(false)
  const itemIds=items.map(i=>i.id).sort().join(',')

  function jump(item?:PaperItem){
    if(!item)return focusItem()
    const destination=Math.floor(items.indexOf(item)/PAGE_SIZE)
    if(destination===page && !confirm)return focusItem(item)
    pendingFocus.current=item
    setConfirm(false)
    setPage(destination)
  }
  function go(destination:number){
    if(destination===page)navigation.current?.scrollIntoView?.({block:'start'})
    setPage(destination)
  }
  useLayoutEffect(()=>{
    if(confirm)return
    navigation.current?.nextElementSibling?.querySelector('[aria-current="page"]')?.scrollIntoView?.({block:'nearest',inline:'nearest'})
    if(pendingFocus.current){
      focusItem(pendingFocus.current)
      pendingFocus.current=null
    }else{
      navigation.current?.scrollIntoView?.({block:'start'})
    }
  },[page,confirm])

  async function readPhoto(event:ChangeEvent<HTMLInputElement>){
    const file=event.target.files?.[0]
    event.target.value=''
    if(!file || reading)return
    setNotice('')
    setReading(true)
    setError('')
    try {
      const photo=await compressImageForUpload(file,{forceJpeg:true})
      if(!photo.width || photo.mimeType!=='image/jpeg' || photo.bytes>4_000_000){
        setError('사진을 읽을 수 없어요. JPG 사진으로 다시 시도해 주세요.')
        return
      }
      const response=await fetch('/course/vocab-photo/'+fields.testId,{
        method:'POST',headers:{'Content-Type':'image/jpeg'},
        body:Uint8Array.from(atob(photo.base64),c=>c.charCodeAt(0)),
      })
      const data=await response.json()
      if(!response.ok){
        setError(data.error || '사진 인식에 실패했어요.')
        return
      }
      if(data.itemIds!==itemIds || !data.answers){
        setError('시험 구성이 바뀌었어요. 화면을 새로 열어 주세요.')
        return
      }
      const incoming=normalizeAnswers(items,data.answers)
      if(!Object.keys(incoming).length){
        setError('판독한 답이 없어요. 다시 찍거나 답안을 직접 입력해 주세요.')
        return
      }
      const merged={...answers}
      let added=0
      for(const [id,value] of Object.entries(incoming)){
        if(!merged[id]?.trim()){merged[id]=value;added++}
      }
      if(answers && Object.keys(incoming).some(id=>answers[id]?.trim() && answers[id]!==incoming[id])){
        setReplacement(incoming)
        return
      }
      update(merged,true)
      setNotice(added+'개 답안을 추가했어요.')
    } catch {
      setError('사진 인식에 실패했어요. 다시 시도하거나 직접 입력해 주세요.')
    } finally {
      setReading(false)
    }
  }

  if(saved)return <p role="status">채점이 끝났어요. 시험을 다시 열면 결과를 볼 수 있어요.</p>
  const blank=items.filter(i=>!answers?.[i.id]?.trim())
  let tailStart=items.length
  while(photoEndMissing && tailStart>0 && !answers?.[items[tailStart-1].id]?.trim())tailStart--
  const firstMissing=items[tailStart]
  const endWarning=photoEndMissing && firstMissing && !reading && !replacement && (
    <ActionControl type="button" onClick={()=>jump(firstMissing)}
      className="grid min-h-12 gap-1 rounded-xl bg-secondary p-3 text-left text-sm">
      <strong>{firstMissing===last?'마지막 '+last.test_number:firstMissing.test_number+'–'+last.test_number}번 답이 비어 있어요</strong>
      <span>사진 아래쪽이 잘렸을 수 있어요. 종이 시험지와 비교해 주세요.</span>
      <span className="font-semibold text-primary">{firstMissing.test_number}번으로 이동</span>
    </ActionControl>
  )
  function nextBlank(){
    const item=blank.find(i=>i.test_number>lastBlank.current) ?? blank[0]
    if(item){lastBlank.current=item.test_number;jump(item)}
  }
  if(confirm && answers)return <ActionForm
    fields={{...fields,op:'vocabCheck',itemIds,...Object.fromEntries(items.map(i=>['answer-'+i.id,answers[i.id]??'']))}}
    label="최종 제출하고 채점하기" onSaved={()=>{
      try{sessionStorage.removeItem(storageKey)}catch{}
      setSaved(true)
    }}>
    <h2 className="text-xl font-bold">이 답안으로 채점할까요?</h2>
    <p>총 {items.length}문항 중 {items.length-blank.length}개 입력</p>
    {endWarning}
    {!!blank.length && <ActionControl type="button" className="min-h-12 rounded-xl bg-secondary p-3 text-left text-destructive"
      onClick={()=>jump(blank[0])}>
      미응답 {blank.length}개 · {blank.slice(0,6).map(i=>i.test_number).join(', ')}번{blank.length>6?' 외':''}은 오답으로 처리돼요. 빈칸으로 이동
    </ActionControl>}
    <p className="rounded-xl bg-secondary p-4 font-semibold">채점은 한 번만 가능해요. 제출 후에는 답안과 결과를 바꿀 수 없어요.</p>
    <ActionControl type="button" className="min-h-12 font-semibold" onClick={()=>setConfirm(false)}>답안 다시 확인</ActionControl>
  </ActionForm>

  const busy=reading || !!replacement
  return <section className="min-w-0 py-2">
    <div className="grid gap-2">
      <h2 className="text-lg font-bold">{answers?'답안 확인':'시험지를 촬영해 주세요'}</h2>
      {answers && <p className="text-sm text-muted-foreground">시험지에 적은 답과 화면의 답이 같은지 확인해 주세요. 잘못 인식된 답은 직접 수정할 수 있어요.</p>}
      {!answers && <p className="mb-2 text-sm text-muted-foreground">첫 문항부터 마지막 문항까지 번호와 답이 모두 보이게 찍어 주세요. 인식된 답안은 제출 전까지 수정할 수 있어요.</p>}
      <div className="flex flex-wrap items-center gap-2">
        <FileUpload compact icon={<Camera aria-hidden className="size-5"/>} label={answers?'다시 촬영':'시험지 촬영하기'}
          className={answers?'[&_button]:min-h-11':'w-full [&_button]:min-h-[52px] [&_button]:w-full [&_button]:bg-primary [&_button]:text-primary-foreground [&_button_span]:text-base [&_button_span]:font-bold'}
          accept="image/*" capture="environment" disabled={busy} onChange={readPhoto}/>
      </div>
      {reading && <p role="status">답안을 읽고 있어요…</p>}
      {error && <AlertMessage>{error}</AlertMessage>}
      {notice && <p role="status" className="text-sm text-muted-foreground">{notice}</p>}
      {endWarning}
      {storageFailed && <AlertMessage>임시 저장이 안 돼요. 제출 전까지 이 화면을 유지해 주세요.</AlertMessage>}
      {replacement && answers && <div className="grid gap-2 rounded-xl bg-secondary p-3" role="group" aria-label="재촬영 답안 확인">
        <b>기존 답과 다른 답이 있어요.</b>
        <p className="text-sm">새 사진에서 읽지 못한 답은 그대로 유지해요.</p>
        <ActionControl type="button" className="min-h-12 rounded-xl bg-primary font-semibold text-primary-foreground"
          onClick={()=>{
            const merged={...replacement}
            for(const [id,value] of Object.entries(answers))if(value.trim())merged[id]=value
            update(merged,true);setReplacement(null);setNotice('기존 답안을 유지했어요.')
          }}>기존 답 유지하고 빈칸만 채우기</ActionControl>
        <ActionControl type="button" className="min-h-11" onClick={()=>{
          update({...answers,...replacement},true);setReplacement(null)
          setNotice('새 사진에서 읽은 답안으로 변경했어요.')
        }}>새 사진에서 읽은 답으로 변경</ActionControl>
        <ActionControl type="button" className="min-h-11" onClick={()=>setReplacement(null)}>취소</ActionControl>
      </div>}
    </div>
    {!answers ? <ActionControl type="button" className="min-h-12 w-full font-semibold text-muted-foreground" disabled={reading}
      onClick={()=>{setAnswers({});setError('')}}>답안 직접 입력하기</ActionControl>
    : <>
      <div ref={navigation} />
      <div className="sticky top-0 z-10 mt-2 border-b bg-card pb-2 text-sm font-semibold">
        <div className="flex items-center justify-between gap-2">
          <span>입력 {items.length-blank.length} / {items.length}개</span>
          <ActionControl type="button" className="flex min-h-11 items-center gap-1 rounded-xl px-2 text-primary disabled:text-muted-foreground"
            disabled={busy || !blank.length} onClick={nextBlank}>
            {blank.length ? <>미응답 {blank.length}개 이동 <ChevronDown aria-hidden className="size-4"/></> : '모두 입력했어요'}
          </ActionControl>
        </div>
        {pages>1 && <nav aria-label="답안 구간" className="flex gap-0.5 overflow-x-auto rounded-xl bg-secondary p-1">
          {Array.from({length:pages},(_,index)=>{
            const first=items[index*PAGE_SIZE].test_number
            const last=items[Math.min((index+1)*PAGE_SIZE,items.length)-1].test_number
            return <ActionControl type="button" key={index} disabled={busy} aria-current={page===index?'page':undefined}
              className="min-h-11 min-w-11 flex-1 whitespace-nowrap rounded-[10px] px-0.5 text-[13px] tracking-tight text-muted-foreground aria-[current=page]:bg-card aria-[current=page]:text-primary aria-[current=page]:shadow-sm"
              onClick={()=>go(index)}>{first===last?first:first+'–'+last}</ActionControl>
          })}
        </nav>}
      </div>
      <fieldset disabled={busy} className="min-w-0 divide-y">
        {visible.map((item,index)=><div key={item.id} ref={el=>{if(el)rows.current.set(item.id,el);else rows.current.delete(item.id)}}>
          {(!index || paperPart(item)!==paperPart(visible[index-1])) &&
            <h3 className="pb-1 pt-3 text-sm font-bold text-muted-foreground">{paperPart(item)}</h3>}
          <PaperAnswer item={item} value={answers[item.id]??''}
            change={value=>{update({...answers,[item.id]:value});setNotice('')}}
            next={()=>jump(items[start+index+1])}/>
        </div>)}
      </fieldset>
      <div className="sticky bottom-0 z-10 flex gap-2 bg-card pt-2 pb-[max(8px,env(safe-area-inset-bottom))]">
        {pages>1 && <ActionControl type="button" className="min-h-[52px] rounded-[15px] bg-secondary px-4 font-semibold disabled:opacity-50"
          disabled={busy || page===0} onClick={()=>go(page-1)}>이전</ActionControl>}
        <ActionControl ref={review} type="button" className="min-h-[52px] flex-1 rounded-[15px] bg-primary font-bold text-primary-foreground disabled:opacity-50"
          disabled={busy || (lastPage && blank.length===items.length)}
          onClick={()=>lastPage?setConfirm(true):go(page+1)}>
          {lastPage?'제출 전 확인':'다음 '+Math.min(PAGE_SIZE,items.length-start-PAGE_SIZE)+'문항'}
        </ActionControl>
      </div>
    </>}
  </section>
}
