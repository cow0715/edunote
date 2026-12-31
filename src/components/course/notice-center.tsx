'use client'
import { ActionControl, ChoiceInput } from '@/components/ui/interaction'
import {NativeSelect} from '@/components/ui/native-select'
import {Textarea} from '@/components/ui/textarea'
import {confirmAction} from '@/components/ui/confirm-action'

import {NoticeSchedule} from './notice-schedule'
import {fieldsFor,preflight} from '@/lib/notice-planning'
import {BannerEditor,type BannerDraft} from './banner-editor'
import {attachBanner} from './review-actions'
import {ReviewSync,ReviewPanel} from './review-panel'
import {ReviewStatus} from './review-status'
import {copyFor,type Reviews} from '@/lib/talk-review'
import {autoLink,videoTemplate,screens} from '@/lib/talk-destinations'
import {InvitePreview} from './invite-preview'
import {LinkPreview,TalkExample} from './talk-preview'
import {weeklyBanner,talkSample,presets,formats,type TalkKey} from '@/lib/talk-presets'
import {defaults} from '@/lib/notice-center'
import {directPortalEnabled} from '@/lib/direct-portal'
import {useEffect,useRef,useState,useTransition} from 'react'
import Link from 'next/link'
import {useRouter} from 'next/navigation'
import {Check,ChevronRight} from 'lucide-react'
import {toast} from '@/components/ui/feedback'
import {Button} from '@/components/ui/button'
import {Input} from '@/components/ui/input'
import {Dialog,DialogContent,DialogTitle,DialogDescription} from '@/components/ui/dialog'
import {events,plannedTime,type Kind,type Config,type Held,type Rule} from '@/lib/notice-center'
import {NoticeFeed} from './notice-feed'
import {TalkApplication} from './talk-application'
import {isCourseMessage} from '@/lib/talk-application'
import {OperationalMessage} from './operational-message'
import {isOperational,type DraftMap,type OperationalKey} from '@/lib/operational-talk'
import {NoticeControls} from './notice-controls'
import {channels,type DispatchMap} from '@/lib/notice-dashboard'
import {saveNotice} from './notice-actions'

const panel='min-w-0 rounded-panel bg-card p-4 sm:p-5'
const select='min-w-0 min-h-11 max-w-full rounded-xl border bg-background px-3 text-sm'
const muted='text-sm text-muted-foreground'
const groups:[string,Kind[]][]=[['숙제',['homework','check','again']],['시험',['vocab','overdue']],['출결·자료',['absent','makeup','material']],['학습 소식',['answer','weekly']]]
const triggers:Record<Kind,string>={
  invite:'가입을 안내할 때',homework:'숙제 검사 확정 후 미완료 항목이 있으면',check:'재확인 후 미완료 항목이 남으면',again:'재재확인 후에도 미완료 항목이 있으면',
  material:'학생용 수업 자료를 등록하면',mock:'발송하지 않음',vocab:'단어 재시험 대상이 확정되면',overdue:'마감 전날 오후 6시까지 미응시 시',
  absent:'수업 종료 30분 후 자동 결석 시',makeup:'보강 영상 링크를 등록하면',answer:'답변을 등록하면',weekly:'주간 리포트'
}
type Props={drafts?:DraftMap;dispatch?:DispatchMap;fallback?:boolean;incomplete?:boolean;until?:string;lessonsEnabled?:boolean;showHistory?:boolean;smsError?:boolean;canRead?:boolean;reviews?:Reviews;reviewEnabled?:boolean;reportStudents?:{id:string;name:string}[];overrides?:Record<string,Config>;classId:string;classes:{id:string;name:string}[];base:Config;history:Held[];connected:boolean}

export function NoticeCenter({drafts={},dispatch={},fallback=false,incomplete,until,showHistory,smsError,canRead=false,reviews={},reviewEnabled=false,reportStudents=[],classId,classes,base,history,connected,overrides={}}:Props){
  const [scope,setScope]=useState('all')
  const local=overrides[scope]
  const router=useRouter()
  const [tab,setTab]=useState(2)
  const [selected,setSelected]=useState<TalkKey|OperationalKey|null>(null)
  const [messageDirty,setMessageDirty]=useState(false)
  const [previewOnly,setPreviewOnly]=useState(false)
  const [expandedRule,setExpandedRule]=useState<Kind>()
  async function navigate(next:number){
    if(next===tab||pending||(hasEdits&&!await discardEdits()))return
    leaveEditor()
    setPreviewOnly(false)
    if(!before&&JSON.stringify(draft)!==JSON.stringify(local??base)){
      if(!await confirmAction('저장하지 않은 변경사항을 버릴까요?'))return
      setDraft(local??base)
    }
    setSelected(null)
    setTab(next)
  }
  const [draft,setDraft]=useState(local??base)
  const [before,setBefore]=useState<Config|null>(null)
  const [checking,setChecking]=useState(false)
  const [imageDraft,setImageDraft]=useState<BannerDraft>()
  const [assetVersion,setAssetVersion]=useState(0)
  const [banners,setBanners]=useState<Partial<Record<TalkKey,string>>>({})
  const [kind,setKind]=useState<Kind>('vocab')
  const [dialog,setDialog]=useState<'preview'|null>(null)
  const [pending,start]=useTransition()
  const [clock]=useState(()=>new Date())
  const change=(k:Kind,delta:Partial<Rule>)=>setDraft({...draft,rules:{...draft.rules,[k]:{...draft.rules[k],...delta}}})
  const [parentDraft,setParentDraft]=useState(false)
  const editingParent=kind==='invite'&&parentDraft
  const rule=editingParent?{...draft.rules.invite,text:draft.parentInvite,template:draft.parentTemplate}:draft.rules[kind]
  function editTemplate(delta:Partial<Rule>){
    if(editingParent)setDraft({...draft,parentInvite:delta.text??draft.parentInvite,parentTemplate:delta.template??draft.parentTemplate})
    else change(kind,delta)
  }
  const bodyRef=useRef<HTMLTextAreaElement>(null)
  function insertField(field:string){
    const el=bodyRef.current
    if(!el)return
    const start=el.selectionStart,end=el.selectionEnd
    const token='#{'+field+'}'
    const text=rule.text.slice(0,start)+token+rule.text.slice(end)
    if(text.length>1000){toast.error('본문은 1,000자까지 입력할 수 있어요.');return}
    editTemplate({text})
    requestAnimationFrame(()=>{
      el.focus({preventScroll:true})
      el.setSelectionRange(start+token.length,start+token.length)
    })
  }
  function timing(k:Kind){
    const item=draft.rules[k]
    const off=!item.student&&!item.parent
    return <>
              <NativeSelect aria-label={events[k][0]+' 받는 사람'} className={select} value={item.student?(item.parent?'both':'student'):item.parent?'parent':'off'} onChange={e=>change(k,{student:['both','student'].includes(e.target.value),parent:['both','parent'].includes(e.target.value)})}>
                <option value="off">사용 안 함</option><option value="both">학생 + 보호자</option><option value="student">학생만</option><option value="parent">보호자만</option>
              </NativeSelect>
              {k==='weekly'?<NativeSelect aria-label="리포트 요일" className={select} disabled={off} value={draft.weekday} onChange={e=>setDraft({...draft,weekday:Number(e.target.value)})}>{[...'일월화수목금토'].map((day,i)=><option key={day} value={i}>{day}요일</option>)}</NativeSelect>:
                <NativeSelect className={select} aria-label={events[k][0]+' 발송 시점'} disabled={off} value={item.time?'time':'now'} onChange={e=>change(k,{time:e.target.value==='time'?'18:00':''})}><option value="now">발생 즉시</option><option value="time">시간 지정</option></NativeSelect>}
              {(item.time||k==='weekly')&&<Input disabled={off} className="min-h-11 min-w-0 rounded-xl border bg-background px-2" type="time" aria-label={events[k][0]+' 시각'} value={item.time} onChange={e=>change(k,{time:e.target.value})}/>}
    </>
  }
  function deadline(k:'mock'|'vocab'){
    return <>
          <NativeSelect className={select} aria-label={events[k][0]+' 기한'} value={draft.rules[k].retryDays??3} onChange={e=>change(k,{retryDays:Number(e.target.value)})}>
            {Array.from({length:31},(_,day)=><option key={day} value={day}>{day?day+'일 후':'당일'}</option>)}
          </NativeSelect>
          <Input type="time" className="min-h-11 rounded-xl border bg-background px-2" aria-label={events[k][0]+' 마감 시각'} value={draft.rules[k].retryTime??'21:00'} onChange={e=>change(k,{retryTime:e.target.value})}/>
    </>
  }
  const designKey:TalkKey=editingParent?'guardian':kind
  const preset=presets[designKey]
  const initial=defaults()
  const unedited=kind!=='invite'&&rule.text===initial.rules[kind].text&&!rule.format&&!rule.headline&&!rule.buttonLabel&&!rule.template
  const activeReview=reviews[designKey]
  const signupRole=editingParent?'guardian':'invite'
  const signupCopy=copyFor(draft,signupRole)
  const editing=!!before
  const fallbackBanner=designKey==='weekly'?weeklyBanner:undefined
  const banner=scope!=='all'?fallbackBanner:(editing&&imageDraft!==undefined?imageDraft?.src:banners[designKey])??fallbackBanner
  const draftIssues=editing?preflight(designKey,copyFor(draft,designKey),'000000',!!banner,true):[]
  const dirty=messageDirty||JSON.stringify(draft)!==JSON.stringify(local??base)||(editing&&imageDraft!==undefined)
  useEffect(()=>{
    if(!dirty)return
    const warn=(event:BeforeUnloadEvent)=>{event.preventDefault();event.returnValue=true}
    window.addEventListener('beforeunload',warn)
    return ()=>window.removeEventListener('beforeunload',warn)
  },[dirty])
  const hasEdits=messageDirty||!!before&&(imageDraft!==undefined||JSON.stringify(before)!==JSON.stringify(draft))
  const discardEdits=()=>confirmAction('수정 중인 문구를 취소할까요?')
  function leaveEditor(){
    setMessageDirty(false)
    if(before)setDraft(before)
    setBefore(null)
    setChecking(false)
    setPreviewOnly(false)
    return true
  }
  async function choose(key:TalkKey){
    if(key===designKey||(hasEdits&&!await discardEdits()))return
    leaveEditor()
    setKind(key==='guardian'?'invite':key)
    setParentDraft(key==='guardian')
  }
  function begin(){
    setPreviewOnly(false)
    setImageDraft(undefined)
    setBefore(draft)
    setChecking(false)
    if(unedited)applyPreset()
  }
  async function applyPreset(){
    if(!unedited&&!await confirmAction('현재 편집 중인 문구를 추천 시안으로 바꿀까요? 설정을 저장하기 전까지 기존 설정은 유지됩니다.'))return
    if(kind==='invite'){
      editTemplate({text:preset.body,template:''})
    }else{
      change(kind,{text:preset.body,template:'',listLabels:undefined,format:preset.format,headline:preset.format==='image'?'':preset.title,buttonLabel:preset.button,buttonUrl:autoLink})
    }
  }
  function run(work:()=>Promise<void>){
    start(async()=>{try{await work()}catch{toast.error('처리하지 못했어요. 새로고침 후 다시 확인해 주세요.')}})
  }
  const save=()=>run(async()=>{
    if((draft.rules.weekly.student||draft.rules.weekly.parent)&&!draft.rules.weekly.time){
      if(!editing){setTab(0);setExpandedRule('weekly')}
      toast.error('주간 학습 리포트 발송 시간을 선택하세요.');return
    }
    if(editing&&scope==='all'&&imageDraft!==undefined&&(imageDraft===null||rule.format==='image')){
      const data=new FormData()
      if(imageDraft)data.set('file',imageDraft.file)
      else data.set('remove','yes')
      const result=await attachBanner(designKey,data,draft)
      if(!result){toast.error('저장하지 못했어요. 이미지 규격과 문구 설정을 확인해 주세요.');return}
      setBanners(prev=>({...prev,[designKey]:result.src||undefined}))
      setAssetVersion(v=>v+1)
      setImageDraft(undefined)
    }else if(!await saveNotice(scope,draft)){toast.error('문구, 버튼 이름과 https 주소, 발송 시간을 확인해 주세요.');return}
    setBefore(null)
    toast.success('설정을 저장했습니다.')
    router.refresh()
  })
  return <div className="mx-auto grid min-w-0 grid-cols-1 max-w-6xl gap-3 pb-20 text-foreground sm:gap-4 max-sm:[&_button]:min-h-11 max-sm:[&_select]:text-base max-sm:[&_input:not([type=checkbox])]:text-base max-sm:[&_textarea]:text-base">
    {canRead&&connected&&<ReviewSync reviews={reviews}/>}
    <header className="flex flex-wrap items-center justify-between gap-2">
      <h1 className="text-2xl font-bold tracking-tight">알림 관리</h1>
      <Link className="flex min-h-11 items-center text-sm font-semibold text-primary" href={'/students?view=accounts'+(classId!=='all'?'&classId='+encodeURIComponent(classId):'')}>카카오 가입 현황<ChevronRight size={16}/></Link>
    </header>
    <nav aria-label="알림 관리" className="grid grid-cols-3 rounded-[18px] bg-muted p-1 sm:max-w-lg">
      {([2,3,1] as const).map((id,i)=>{
        const active=tab===id||id===3&&(tab===0||tab===5)
        return <ActionControl key={id} className={'min-h-11 rounded-[14px] text-sm font-semibold '+(active?'bg-card text-foreground':'text-muted-foreground hover:text-foreground')} aria-pressed={active} onClick={()=>navigate(id)}>{['발송 현황','발송 설정','메시지 관리'][i]}</ActionControl>
      })}
    </nav>
    {tab===2&&<NoticeFeed {...{history,classId,classes,until,incomplete,smsError,showHistory}}/>}
    {tab===3&&<NoticeControls {...{reviews,dispatch,connected,fallback,navigate}} manage={key=>{
      setScope('all')
      setDraft(base)
      setTab(1)
      setSelected(key)
      if(!isOperational(key)){
        setKind(key==='guardian'?'invite':key)
        setParentDraft(key==='guardian')
        setChecking(true)
      }
    }}/>}
    {(tab===0||tab===5)&&<div className="grid justify-items-start gap-2">
      <Button variant="outline" onClick={()=>navigate(3)}>← 발송 설정</Button>
      <p className={muted}>예상 일정이에요. 실제로 예약되지는 않아요. 수신자와 야간 설정은 예상 일정에만 적용돼요.</p>
    </div>}
    {tab===5&&JSON.stringify(draft)!==JSON.stringify(local??base)&&<p className={muted}>변경한 설정은 저장한 뒤 예상 일정에 반영돼요.</p>}
    {tab===5&&<NoticeSchedule dispatch={dispatch} classes={classes} initialClass={classId} base={base} overrides={overrides} triggers={triggers}/>}
    {(tab===0||tab===1&&!selected)&&!editing&&<div className={'z-10 flex flex-wrap items-center gap-2 bg-background py-1 sm:sticky sm:top-0 '+(tab===0&&JSON.stringify(draft)!==JSON.stringify(local??base)?'max-sm:sticky max-sm:top-0':'')}>
      {Object.keys(overrides).length?<NativeSelect className={select} aria-label="기존 예외 설정 확인" value={scope} onChange={async e=>{
        const nextScope=e.target.value
        if(JSON.stringify(draft)!==JSON.stringify(local??base)&&!await confirmAction('저장하지 않은 변경사항을 버릴까요?'))return
        setChecking(false);setScope(nextScope);setDraft(overrides[nextScope]??base)
      }}>
        <option value="all">전체 공통 · 기존 예외 {Object.keys(overrides).length}개</option>
        {classes.filter(c=>overrides[c.id]).map(c=><option key={c.id} value={c.id}>{c.name} 예외</option>)}
      </NativeSelect>:<b className="text-sm">전체 수업 공통</b>}
      {local&&<Button disabled={pending} variant="outline" onClick={async ()=>{if(await confirmAction('이 반의 예외 설정을 삭제하고 공통 설정을 적용할까요?'))run(async()=>{await saveNotice(scope,null);setScope('all');setDraft(base);router.refresh()})}}>공통 설정으로 복원</Button>}
      {JSON.stringify(draft)!==JSON.stringify(scope==='all'?base:local??base)&&<span role="status" className="text-sm font-semibold text-primary">저장하지 않은 변경사항</span>}
      {tab===0&&JSON.stringify(draft)!==JSON.stringify(local??base)&&<Button variant="ghost" disabled={pending} onClick={()=>setDraft(local??base)}>변경 취소</Button>}
      {(JSON.stringify(draft)!==JSON.stringify(local??base))&&<Button disabled={pending} className="ml-auto" onClick={save}><Check size={16}/>{pending?'저장 중…':'설정 저장'}</Button>}
    </div>}
    {tab===0&&<section className="grid gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <label className="flex min-h-11 items-center gap-2"><ChoiceInput type="checkbox" checked={draft.quiet} onChange={e=>setDraft({...draft,quiet:e.target.checked})}/> 야간 알림은 오전 8시로 가정 (21시~08시)</label>
      </div>
      {groups.map(([title,items])=><section key={title} className="grid min-w-0 gap-2">
        <h2 className="font-semibold">{title}</h2>
        <div className="divide-y rounded-2xl border bg-card">
        {items.map(k=>{
          const item=draft.rules[k]
          const off=!item.student&&!item.parent
          const open=expandedRule===k
          return <div key={k} className="px-3 text-sm">
            <ActionControl type="button" className="flex min-h-16 w-full items-center gap-2 py-2 text-left" aria-expanded={open} onClick={()=>setExpandedRule(open?undefined:k)}>
              <span className="flex-1"><b>{events[k][0]}</b>
                <span className="mt-1 block text-xs text-muted-foreground">{k==='weekly'?'매주 '+[...'일월화수목금토'][draft.weekday]+'요일':triggers[k]}</span>
              </span>
              <span className={'text-right text-xs '+(off?'text-muted-foreground':'font-medium text-primary')}>{off?'사용 안 함':[item.student?'학생':'',item.parent?'보호자':''].filter(Boolean).join(' · ')+' / '+(item.time||'즉시')}</span>
              <ChevronRight size={16} className={open?'rotate-90':''}/>
            </ActionControl>
            {open&&<div className="flex flex-wrap items-center gap-2 pb-4 max-sm:[&_select]:flex-1">
              {timing(k)}
            <Button variant="outline" className="min-h-11" aria-label={events[k][0]+' 미리보기'} onClick={()=>{setKind(k);setParentDraft(false);setDialog('preview')}}>미리보기</Button>
            </div>}
          </div>
        })}
      </div></section>)}
      <Link href="/students?view=accounts" className="flex min-h-11 items-center justify-self-start text-sm font-semibold text-primary">학생 관리 · 가입 안내<ChevronRight className="size-4" aria-hidden/></Link>
    </section>}
    {tab===1&&!selected&&<div className="grid items-start gap-4 sm:grid-cols-2">
      {([['가입 안내',['invite','guardian']],['출결',['attendance','correction']],['학습',['vocab','homework','answer']],['등록·확정',['material','makeup','again']],['예약',['overdue','absent','weekly']]] as const).map(([title,items])=>
        <section key={title} className={panel}><h2 className="mb-2 font-bold">{title}</h2>
          <div className="divide-y">{items.map(key=>{
            const external=isOperational(key)
            const label=key==='guardian'||key==='invite'||external?channels[key][0]:events[key][0]
            const empty=!external?'초안':drafts[key]?'초안 저장됨':dispatch[key]?.configured?'기존 발송본':'작성 전'
            const info=external||isCourseMessage(key)?dispatch[key]:undefined
            return <ActionControl treatment="row" key={key} className="flex min-h-14 w-full items-center gap-2 py-2 text-left text-sm hover:bg-muted" onClick={()=>{if(external&&scope!=='all'){toast.error('전체 공통을 선택해 주세요.');return}if(!external)choose(key);setSelected(key)}}>
              <span className="grid min-w-0 flex-1 gap-1 font-medium">{label}
                {info&&<span className="text-[13px] font-normal text-muted-foreground">{info.paused?'발송 중지':info.unavailable??'발송 가능'}</span>}</span><ReviewStatus id={key} review={external||scope==='all'?reviews[key]:undefined} empty={empty}/><ChevronRight aria-hidden size={16} className="shrink-0 text-muted-foreground"/>
            </ActionControl>
          })}</div>
        </section>)}
    </div>}
    {tab===1&&selected&&<Button disabled={pending} variant="outline" className="justify-self-start" onClick={async ()=>{if(hasEdits&&!await discardEdits())return;leaveEditor();setSelected(null)}}>← 메시지 목록</Button>}
    {tab===1&&selected&&isOperational(selected)&&<OperationalMessage key={selected} id={selected} info={dispatch[selected]} draft={drafts[selected]} review={reviews[selected]}
      readable={canRead&&connected} enabled={reviewEnabled&&connected} onDirty={setMessageDirty}/>}
    {tab===1&&selected===designKey&&<section className={panel}>
        <div className="min-w-0">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <h2 className="flex flex-wrap items-center gap-2 font-semibold">{preset.title||events[kind][0]} <ReviewStatus id={designKey} review={scope==='all'?reviews[designKey]:undefined}/></h2>
            {!editing&&<div className="flex flex-wrap gap-2">
              <Button disabled={pending} onClick={begin}>문구 수정</Button>
              {scope==='all'&&<Button variant="outline" aria-expanded={checking} onClick={()=>setChecking(!checking)}>{checking?'검수 설정 닫기':'검수 관리'}</Button>}
            </div>}
          </div>
          {scope==='all'&&!editing&&isCourseMessage(designKey)&&<div className="mb-4">
            <TalkApplication key={designKey} id={designKey} info={dispatch[designKey]} review={activeReview} enabled={reviewEnabled&&connected&&canRead}/>
          </div>}
          {kind==='invite'&&<p className={muted}>학생 관리에서 가입을 안내할 때 사용해요. {directPortalEnabled?'버튼은 학생 또는 학부모 로그인 화면을 열어요.':'버튼은 개인별 가입 링크를 열어요.'}</p>}
          {editing&&<div className="sticky top-0 z-10 mb-3 grid grid-cols-2 gap-1 rounded-xl bg-muted p-1 xl:hidden">
            <Button variant={previewOnly?'ghost':'secondary'} aria-pressed={!previewOnly} onClick={()=>setPreviewOnly(false)}>편집</Button>
            <Button variant={previewOnly?'secondary':'ghost'} aria-pressed={previewOnly} onClick={()=>setPreviewOnly(true)}>미리보기</Button>
          </div>}
          <div className={'grid min-w-0 items-start gap-5 '+(editing||checking?'xl:grid-cols-2':'')}>
            {editing&&<div className={'min-w-0 gap-3 '+(previewOnly?'hidden xl:grid':'grid')}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <b className="text-sm">메시지 내용</b><Button variant="outline" size="sm" onClick={applyPreset}>추천 시안 복원</Button>
                {kind==='invite'&&directPortalEnabled&&activeReview?.latest.copy.url.startsWith('https://')&&<Button variant="outline" size="sm" onClick={()=>{
                  const copy=activeReview.latest.copy
                  setDraft({...draft,...(editingParent?{parentInvite:copy.content}:{rules:{...draft.rules,invite:{...draft.rules.invite,text:copy.content}}}),
                    signupButtons:{...draft.signupButtons,[signupRole]:{label:copy.button,url:copy.url}}})
                }}>검수본으로 초안 채우기</Button>}
              </div>
              {kind!=='invite'&&<label className="grid gap-2 text-sm font-semibold">템플릿 유형
                <NativeSelect className={select+' w-full'} disabled={pending} value={rule.format??(rule.headline?'title':'plain')} onChange={e=>{
                  const format=e.target.value as Rule['format']
                  change(kind,{format,headline:format==='title'||format==='list'?rule.headline||preset.title:''})
                }}>
                  <option value="plain">기본형</option><option value="title">강조형</option>
                  <option value="image">이미지형</option>
                  {preset.items?.length&&<option value="list">리스트형</option>}
                </NativeSelect>
              </label>}
              {rule.format==='image'&&(scope==='all'?<BannerEditor key={designKey} disabled={pending} src={banner} fallback={fallbackBanner} onChange={setImageDraft}/>:<p className={muted}>이미지는 전체 공통 설정에서 관리합니다.</p>)}
      <label className="text-sm font-semibold">알림톡 문구 초안<Textarea ref={bodyRef} value={rule.text} maxLength={1000} className="mt-2 block w-full rounded-xl border bg-background p-3 text-sm font-normal" rows={6} onChange={e=>editTemplate({text:e.target.value})}/></label>
      {kind==='invite'&&directPortalEnabled?<p className={muted}>로그인 안내는 학생 이름 등 변수 없이 작성해 주세요.</p>:<section className="grid min-w-0 gap-2 text-sm">
        <h3 className="font-semibold">자동 입력 항목</h3>
        <p className={muted}>본문에 넣을 위치를 누르고 항목을 선택하세요. 회색 글씨는 예시예요.</p>
        <div className="flex flex-wrap gap-2">{fieldsFor(designKey).map(v=>
          <Button key={v} aria-label={v+' 추가'} type="button" variant="outline" className="min-h-11 gap-2 px-3" onClick={()=>insertField(v)}>
            + {v}<span className="text-xs font-normal text-muted-foreground">{talkSample('#{'+v+'}')}</span>
          </Button>)}</div>
      </section>}
      {kind!=='invite'&&<>
        {rule.format==='list'&&preset.items&&<ListEditor labels={preset.items.map(([label])=>label)} selected={rule.listLabels} update={listLabels=>editTemplate({listLabels})}/>}
        {(rule.format==='list'||rule.format==='title'||(!rule.format&&rule.headline))&&<label className="text-sm">{rule.format==='list'?'목록 제목':'강조 제목'}<Input maxLength={30} placeholder="예시 · 단어 재시험 안내" value={rule.headline??''} onChange={e=>editTemplate({headline:e.target.value})}/></label>}
      </>}
      <section className="grid min-w-0 gap-2 border-t pt-4 text-sm">
        <h3 className="font-semibold">{kind==='invite'?'가입 링크':'버튼 설정'}</h3>
        {kind==='invite'?directPortalEnabled?<div className="grid gap-2">
          <label>버튼 이름<Input maxLength={14} value={signupCopy.button} onChange={e=>setDraft({...draft,signupButtons:{...draft.signupButtons,[signupRole]:{label:e.target.value,url:signupCopy.url}}})}/></label>
          <label>버튼 연결 주소<Input type="url" maxLength={300} value={signupCopy.url} onChange={e=>setDraft({...draft,signupButtons:{...draft.signupButtons,[signupRole]:{label:signupCopy.button,url:e.target.value.trim()}}})}/></label>
        </div>:<p className={muted}>{preset.button} · 개인별 인증 화면으로 자동 연결돼요.</p>:<>
          <label className="grid gap-1">연결 화면
            <NativeSelect className={select+' w-full'} value={rule.buttonUrl===autoLink?'auto':rule.buttonUrl===videoTemplate?'video':rule.buttonUrl||rule.buttonLabel?'url':'none'}
              onChange={e=>editTemplate(e.target.value==='none'?{buttonLabel:'',buttonUrl:''}:{buttonLabel:rule.buttonLabel||preset.button,buttonUrl:e.target.value==='auto'?autoLink:e.target.value==='video'?videoTemplate:''})}>
              {kind==='makeup'&&<option value="video">이번 수업 유튜브 영상 바로 열기</option>}
              <option value="auto">{screens[kind][0]}</option>
              <option value="url">직접 URL 입력</option>
              <option value="none">버튼 없음</option>
            </NativeSelect>
          </label>
          {(rule.buttonLabel||rule.buttonUrl)&&<>
            <label>버튼 이름<Input maxLength={14} value={rule.buttonLabel??''} onChange={e=>editTemplate({buttonLabel:e.target.value})}/></label>
            {rule.buttonUrl!==autoLink&&rule.buttonUrl!==videoTemplate&&
              <label>버튼 연결 주소<Input maxLength={500} type="url" placeholder="https://" value={rule.buttonUrl??''} onChange={e=>editTemplate({buttonUrl:e.target.value.trim()})}/></label>}
            <LinkPreview key={kind+scope} id={kind} url={rule.buttonUrl??''} students={reportStudents} scope={scope}/>
        </>}
        </>}
      </section>
      <section className="grid min-w-0 gap-2 border-t pt-4 text-sm">
        <h3 className="font-semibold">발송 조건</h3>
        {kind==='invite'?<p>학생 관리에서 가입 안내를 보낼 때</p>:<>
          <p className={muted}>{triggers[kind]}</p>

          {(kind==='vocab')&&<>
            <b className="mt-2">재시험 문구 예시 시각</b>
            <div className="flex flex-wrap items-center gap-2">수업일 기준 {deadline(kind)}</div>
            <p className={muted}>제출과 복습에는 영향을 주지 않아요.</p>
          </>}
        </>}
      </section>

              {!!draftIssues.length&&<div className="rounded-xl bg-muted p-3 text-sm" role="status">
                <b>검수 전 확인 · {draftIssues.length}건</b>
                <ul className="list-disc pl-4">{draftIssues.map(issue=><li key={issue}>{issue}</li>)}</ul>
              </div>}
              {activeReview?.approved&&scope==='all'&&<details className="rounded-xl border p-3 text-sm"><summary className="cursor-pointer">기존 승인 문구와 비교</summary><p className="mt-2 whitespace-pre-wrap break-words">{activeReview.approved.copy.content}</p></details>}
              <div className="flex justify-end gap-2">
                <Button variant="outline" disabled={pending} onClick={()=>{setDraft(before);setBefore(null);setPreviewOnly(false)}}>취소</Button>
                <Button disabled={pending} onClick={save}>{pending?'저장 중…':'저장'}</Button>
              </div>
            </div>}
            <div className={checking?"grid min-w-0 gap-3":"hidden"}>
              {dirty&&!editing&&<Button variant="outline" disabled={pending} onClick={save}>검수 설정 저장</Button>}
              <div className="min-w-0">
              {unedited&&<p className="mb-2 text-sm">추천 시안을 사용하려면 문구 수정 후 저장하세요.</p>}
      {scope==='all'?<ReviewPanel key={designKey+assetVersion} id={designKey} readable={canRead&&connected} selected={draft.categories?.[designKey]} onSelect={code=>setDraft({...draft,categories:{...draft.categories,[designKey]:code}})} onAsset={setBanners} review={reviews[designKey]} enabled={!unedited&&reviewEnabled&&connected} copy={copyFor(draft,designKey)} saved={copyFor(base,designKey)} legacy={rule.template}/>:<p className={muted}>검수는 공통 설정에서 관리합니다.</p>}

            </div>
            </div>
            <div className={'mx-auto w-full min-w-0 max-w-[370px] xl:sticky xl:top-20 '+(editing&&!previewOnly||checking?'hidden xl:block':'')}>
              <p className={muted}>{unedited?'추천 시안 · '+formats[preset.format]:editing?'실시간 미리보기':'저장한 문구'} · 예시 데이터</p>
              {kind==='invite'?<InvitePreview parent={editingParent} name="김민수" invitation={{student:rule.text,parent:rule.text}} button={directPortalEnabled?signupCopy.button:undefined}/>:<TalkExample scope={scope} key={designKey} id={designKey} banner={banner} rule={unedited?undefined:rule} students={reportStudents}/>}
              {rule.format==='image'&&<p className={muted}>{banner===weeklyBanner?'주간 리포트 기본 이미지':banner?'첨부 이미지 미리보기':'예시 이미지 · 실제 검수에는 이미지 첨부가 필요합니다.'}</p>}
              {!checking&&activeReview?.latest.reason&&scope==='all'&&<p className="text-sm text-destructive">{activeReview.latest.reason}</p>}
            </div>
          </div>
        </div>
    </section>}
    <Dialog open={!!dialog} onOpenChange={v=>{if(!v&&!pending)setDialog(null)}}><DialogContent className="admin-panel max-h-[90dvh] overflow-auto">
      <DialogTitle>알림톡 · {events[kind][0]} 미리보기</DialogTitle>
      <DialogDescription>이 화면에서 설정을 저장해도 즉시 발송되지 않습니다.</DialogDescription>
        {unedited&&<p className={muted}>추천 시안 · 저장 전 예시</p>}
        {kind==='invite'?<InvitePreview parent={editingParent} name="김민수" invitation={{student:rule.text,parent:rule.text}} button={directPortalEnabled?signupCopy.button:undefined}/>:<TalkExample scope={scope} id={designKey} banner={banners[designKey]??fallbackBanner} rule={unedited?undefined:rule} students={reportStudents}/>}
        <p className={muted}>예시 화면 · {rule.student||rule.parent?[rule.student?'학생':'',rule.parent?'보호자':''].filter(Boolean).join(' + ')+' · '+plannedTime(draft,kind,clock)+' 기준 예시':'사용 안 함'}</p>
        <Button onClick={()=>{setDialog(null);setTab(1);setSelected(designKey);begin()}}>알림 문구 수정</Button>
    </DialogContent></Dialog>
  </div>
}

function ListEditor({labels,selected=labels,update}:{labels:string[];selected?:string[];update:(labels:string[])=>void}){
  function move(index:number,step:number){
    const next=[...selected]
    next.splice(index+step,0,...next.splice(index,1))
    update(next)
  }
  return <fieldset className="min-w-0 border-t pt-2 text-sm">
    <legend className="font-medium">목록 구성 · 표시할 항목과 순서</legend>
    {[...selected,...labels.filter(label=>!selected.includes(label))].map((label,i)=>{
      const active=i<selected.length
      return <div key={label} className="flex items-center border-b">
        <label className="flex min-h-11 flex-1 items-center gap-2">
          <ChoiceInput className="size-4 accent-primary" type="checkbox" checked={active} disabled={active&&selected.length===1}
            onChange={()=>update(active?selected.filter(v=>v!==label):[...selected,label])}/>{label}
        </label>
        {active&&[-1,1].map(step=><ActionControl treatment="icon" type="button" key={step} className="size-11 rounded-lg hover:bg-muted disabled:opacity-30"
          aria-label={label+(step<0?' 위로':' 아래로')} disabled={i+step<0||i+step>=selected.length} onClick={()=>move(i,step)}>{step<0?'↑':'↓'}</ActionControl>)}
      </div>
    })}
  </fieldset>
}
