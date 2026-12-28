'use client'
import { Input as FieldInput } from '@/components/ui/input'
import { Textarea as FieldTextarea } from '@/components/ui/textarea'
import { confirmAction } from '@/components/ui/confirm-action'
import { NativeSelect } from '@/components/ui/native-select'

import {NoticeSchedule} from './notice-schedule'
import {fieldsFor,preflight} from '@/lib/notice-planning'
import {BannerEditor,type BannerDraft} from './banner-editor'
import {attachBanner} from './review-actions'
import {ReviewSync,ReviewPanel} from './review-panel'
import {copyFor,states,type Reviews} from '@/lib/talk-review'
import {autoLink,videoTemplate,screens} from '@/lib/talk-destinations'
import {InvitePreview} from './invite-preview'
import {LinkPreview,TalkExample} from './talk-preview'
import {talkSample,presets,formats,type TalkKey} from '@/lib/talk-presets'
import {defaults} from '@/lib/notice-center'
import {directPortalEnabled} from '@/lib/direct-portal'
import {useRef,useState,useTransition} from 'react'
import Link from 'next/link'
import {useRouter} from 'next/navigation'
import {Bell,BellOff,Check,ChevronRight} from 'lucide-react'
import {toast} from '@/components/ui/feedback'
import {Button} from '@/components/ui/button'
import {Input} from '@/components/ui/input'
import {Dialog,DialogContent,DialogTitle,DialogDescription} from '@/components/ui/dialog'
import {events,kinds,plannedTime,type Kind,type Config,type Held,type Rule} from '@/lib/notice-center'
import {NoticeContact} from './notice-contact'
import {saveNotice} from './notice-actions'

const panel='min-w-0 rounded-2xl border bg-card p-3 sm:p-5'
const select='min-w-0 min-h-11 max-w-full rounded-xl border bg-background px-3 text-sm'
const muted='text-sm text-muted-foreground'
const tabs=['자동 발송','문구 관리','발송 이력','설정','','발송 예정']
const sections=[{name:'발송 현황',ids:[5,2]},{name:'자동 발송',ids:[0]},{name:'메시지 관리',ids:[1]}]
const groups:[string,Kind[]][]=[['숙제',['homework','check','again']],['시험',['vocab','overdue']],['출결·보강',['absent','makeup']],['학습 소식',['answer','weekly']]]
const triggers:Record<Kind,string>={
  invite:'가입을 안내할 때',homework:'조교가 미완료로 기록하면',check:'숙제 재확인 결과를 기록하면',again:'두 번째 재확인 결과를 기록하면',
  mock:'모의고사 오답이 있으면',vocab:'단어시험 오답이 있으면',overdue:'마감 전까지 응시하지 않으면',
  absent:'결석으로 처리하면',makeup:'보강 영상 링크를 등록하면',answer:'답변을 등록하면',weekly:'주간 리포트'
}
const labels:Record<string,string>={'승인 대기':'보류 · 미발송',no_config:'미발송 · 설정 확인',superseded:'제외 · 이전 기록',no_phone:'실패 · 명부 번호 확인',delivered:'전달 완료',accepted:'접수',failed:'실패',unknown:'확인 필요',skipped:'제외',sending:'처리 중'}
type Props={lessonsEnabled?:boolean;showHistory?:boolean;smsError?:boolean;canRead?:boolean;reviews?:Reviews;reviewEnabled?:boolean;reportStudents?:{id:string;name:string}[];overrides?:Record<string,Config>;classId:string;classes:{id:string;name:string}[];base:Config;history:Held[];connected:boolean}

export function NoticeCenter({lessonsEnabled=false,showHistory,smsError,canRead=false,reviews={},reviewEnabled=false,reportStudents=[],classId,classes,base,history,connected,overrides={}}:Props){
  const [scope,setScope]=useState('all')
  const local=overrides[scope]
  const router=useRouter()
  const [tab,setTab]=useState((classId!=='all'||showHistory)?2:5)
  const [previewOnly,setPreviewOnly]=useState(false)
  const [expandedRule,setExpandedRule]=useState<Kind>()
  async function navigate(next:number){
    if(next===tab||pending||(hasEdits&&!await confirmAction('수정 중인 문구를 취소할까요?')))return
    leaveEditor()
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
  const [contact,setContact]=useState<string>()
  const [channel,setChannel]=useState('전체')
  const [logQuery,setLogQuery]=useState('')
  const [onlyErrors,setOnlyErrors]=useState(false)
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
              {(item.time||k==='weekly')&&<FieldInput disabled={off} className="min-h-11 min-w-0 rounded-xl border bg-background px-2" type="time" aria-label={events[k][0]+' 시각'} value={item.time} onChange={e=>change(k,{time:e.target.value})}/>}
    </>
  }
  function deadline(k:'mock'|'vocab'){
    return <>
          <NativeSelect className={select} aria-label={events[k][0]+' 기한'} value={draft.rules[k].retryDays??3} onChange={e=>change(k,{retryDays:Number(e.target.value)})}>
            {Array.from({length:31},(_,day)=><option key={day} value={day}>{day?day+'일 후':'당일'}</option>)}
          </NativeSelect>
          <FieldInput type="time" className="min-h-11 rounded-xl border bg-background px-2" aria-label={events[k][0]+' 마감 시각'} value={draft.rules[k].retryTime??'21:00'} onChange={e=>change(k,{retryTime:e.target.value})}/>
    </>
  }
  const designKey:TalkKey=editingParent?'guardian':kind
  const preset=presets[designKey]
  const initial=defaults()
  const unedited=kind!=='invite'&&rule.text===initial.rules[kind].text&&!rule.format&&!rule.headline&&!rule.buttonLabel&&!rule.template
  const activeReview=reviews[designKey]
  const signupRole=editingParent?'guardian':'invite'
  const signupCopy=copyFor(draft,signupRole)
  const reviewStatus=(key:TalkKey)=>scope==='all'&&reviews[key]?states[reviews[key].latest.status]:'초안'
  const editing=!!before
  const banner=scope!=='all'?undefined:editing&&imageDraft!==undefined?imageDraft?.src:banners[designKey]
  const draftIssues=editing?preflight(designKey,copyFor(draft,designKey),'000000',!!banner,true):[]
  const hasEdits=!!before&&(imageDraft!==undefined||JSON.stringify(before)!==JSON.stringify(draft))
  function leaveEditor(){
    if(before)setDraft(before)
    setBefore(null)
    setChecking(false)
    setPreviewOnly(false)
  }
  async function choose(key:TalkKey){
    if(key===designKey||(hasEdits&&!await confirmAction('수정 중인 문구를 취소할까요?')))return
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
      change(kind,{text:preset.body,template:'',listLabels:undefined,format:preset.format,headline:preset.format==='image'?'':preset.title,buttonLabel:preset.button,buttonUrl:kind==='makeup'?videoTemplate:autoLink})
    }
  }
  const title=(h:Held)=>h.kind==='sms'?'문자':h.kind==='blocked'?'알림톡':events[h.kind][0]
  const needsReview=(h:Held)=>['failed','unknown','no_phone','skipped','no_config'].includes(h.status)
  const deliveryLabel=(h:Held)=>h.status==='blocked'?h.reason??'미발송':h.account
    ? ({accepted:'접수 · 결과 대기',delivered:'수신 완료',failed:'발송 실패',unknown:'결과 확인 필요'} as Record<string,string>)[h.status]??'결과 확인 필요'
    : labels[h.status]??h.status
  const logs=history.filter(h=>{
    if(onlyErrors&&!needsReview(h))return false
    if(channel==='미발송'&&h.status!=='blocked')return false
    if(channel==='미가입'||channel==='가입 완료'){
      if(h.account!==channel)return false
    }else if(channel==='보류'&&h.status!=='승인 대기')return false
    else if(channel==='문자'&&h.kind!=='sms')return false
    else if(channel==='알림톡'&&(h.kind==='sms'||h.status==='승인 대기'))return false
    return [h.name,h.detail,title(h),deliveryLabel(h),h.account,h.reason].join(' ').includes(logQuery.trim())
  }).sort((a,b)=>Date.parse(b.date)-Date.parse(a.date))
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
    <header className="flex items-center justify-between">
      <h1 className="text-2xl font-bold tracking-tight">알림 관리</h1>
      <Button variant="outline" aria-pressed={tab===3} onClick={()=>navigate(tab===3?5:3)}>{tab===3?'현황으로':'설정'}</Button>
    </header>
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-xl bg-primary/5 px-3 py-2 text-sm">
      {lessonsEnabled&&connected?<><Bell size={16} className="text-primary"/><b>학생 수업 알림 자동 발송</b><span className="text-xs">숙제 미완료 · 단어 재시험 / 보호자 가입 안내는 강사가 직접 발송</span></>:<><BellOff size={16} className="text-primary"/><b>자동 발송 중지</b></>}
      <span className="text-xs">{tab===5?'예상 일정이며 실제 예약은 없습니다.':'이 화면의 일정 설정은 미리보기에만 적용됩니다.'}</span>
      <Link className="ml-auto flex min-h-9 items-center font-medium text-primary" href="/students?view=accounts">가입 안내<ChevronRight size={16}/></Link>
    </div>
    <nav aria-label="알림 관리" className="grid grid-cols-3 border-b">
      {sections.map(section=><button key={section.name} aria-pressed={section.ids.includes(tab)} className={'min-h-11 border-b-2 text-sm font-semibold '+(section.ids.includes(tab)?'border-primary text-primary':'border-transparent text-muted-foreground')} disabled={pending} onClick={()=>navigate(section.ids[0])}>{section.name}</button>)}
    </nav>
    {sections.filter(section=>section.ids.length>1&&section.ids.includes(tab)).map(section=>
      <div key={section.name} className="flex flex-wrap gap-1">
        {section.ids.map(i=><Button key={i} variant={tab===i?'secondary':'ghost'} aria-pressed={tab===i&&(i!==2||!onlyErrors)} onClick={()=>{navigate(i);setOnlyErrors(false);setChannel("전체")}}>{tabs[i]}</Button>)}
        {section.ids.includes(2)&&<Button variant={onlyErrors&&tab===2?'secondary':'ghost'} onClick={()=>{navigate(2);setChannel("전체");setLogQuery("");setOnlyErrors(true)}}>실패·확인 {history.filter(needsReview).length}</Button>}
      </div>)}
    {tab===5&&JSON.stringify(draft)!==JSON.stringify(local??base)&&<p className={muted}>저장하지 않은 변경사항은 예상 일정에서 제외됩니다.</p>}
    {tab===5&&<NoticeSchedule classes={classes} initialClass={classId} base={base} overrides={overrides} triggers={triggers}/>}
    {tab!==2&&tab!==5&&!editing&&<div className={'z-10 flex flex-wrap items-center gap-2 bg-background py-1 sm:sticky sm:top-0 '+(tab===0&&JSON.stringify(draft)!==JSON.stringify(local??base)?'max-sm:sticky max-sm:top-0':'')}>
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
      {((tab!==1&&tab!==0)||checking||JSON.stringify(draft)!==JSON.stringify(local??base))&&<Button disabled={pending} className="ml-auto" onClick={save}><Check size={16}/>{pending?'저장 중…':'설정 저장'}</Button>}
    </div>}
    {tab===0&&<section className="grid gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <span>{draft.quiet?'밤 9시~오전 8시 알림은 오전 8시에 발송':'야간에도 발송'} · 한국 시간</span>
        <Button variant="outline" size="sm" onClick={()=>setTab(3)}>야간 설정</Button>
      </div>
      {groups.map(([title,items])=><section key={title} className="grid min-w-0 gap-2">
        <h2 className="font-semibold">{title}</h2>
        <div className="divide-y rounded-2xl border bg-card">
        {items.map(k=>{
          const item=draft.rules[k]
          const off=!item.student&&!item.parent
          const open=expandedRule===k
          return <div key={k} className="px-3 text-sm">
            <button type="button" className="flex min-h-16 w-full items-center gap-2 py-2 text-left" aria-expanded={open} onClick={()=>setExpandedRule(open?undefined:k)}>
              <span className="flex-1"><b>{events[k][0]}</b>
                <span className="mt-1 block text-xs text-muted-foreground">{k==='weekly'?'매주 '+[...'일월화수목금토'][draft.weekday]+'요일':triggers[k]}</span>
              </span>
              <span className={'text-right text-xs '+(off?'text-muted-foreground':'font-medium text-primary')}>{off?'사용 안 함':[item.student?'학생':'',item.parent?'보호자':''].filter(Boolean).join(' · ')+' / '+(item.time||'즉시')}</span>
              <ChevronRight size={16} className={open?'rotate-90':''}/>
            </button>
            {open&&<div className="flex flex-wrap items-center gap-2 pb-4 max-sm:[&_select]:flex-1">
              {timing(k)}
            <Button variant="outline" className="min-h-11" aria-label={events[k][0]+' 미리보기'} onClick={()=>{setKind(k);setParentDraft(false);setDialog('preview')}}>미리보기</Button>
            </div>}
          </div>
        })}
      </div></section>)}
      <section className="grid gap-3 rounded-xl border p-4">
        <h3 className="font-semibold">재시험 기본 기한</h3>
        <p className={muted}>수업일 기준 · 한국 시간. 주차별 시험 화면에서 따로 변경할 수 있어요.</p>
        {(['vocab'] as const).map(k=><div key={k} className="flex flex-wrap items-center gap-2 text-sm">
          <b className="w-28">{events[k][0]}</b>
          {deadline(k)}
        </div>)}
      </section>
      <Link href="/students?view=accounts" className="justify-self-start text-sm font-semibold text-primary">학생 관리에서 가입 안내 열기 →</Link>
    </section>}
    {tab===1&&<section className={panel+' grid min-w-0 items-start gap-5 sm:grid-cols-[200px_minmax(0,1fr)]'}>
        <div className="hidden space-y-1 sm:block">
          {(['vocab','weekly','makeup','absent','homework','check','again','overdue','answer','invite','guardian'] as const).map(k=>
            <button disabled={pending} key={k} aria-pressed={designKey===k} onClick={()=>choose(k)} className={'flex min-h-11 w-full flex-wrap items-center justify-between gap-1 rounded-lg px-3 py-2 text-left text-sm '+(designKey===k?'bg-primary/10 font-bold text-primary':'hover:bg-muted')}>
              {k==='guardian'?'보호자 가입 안내':k==='invite'?'학생 가입 안내':events[k][0]}<span className="text-xs font-normal text-muted-foreground">{reviewStatus(k)}</span>
            </button>)}
        </div>
        <div className="min-w-0">
          <NativeSelect className={select+' mb-3 w-full sm:hidden'} disabled={pending} aria-label="알림 선택" value={designKey} onChange={e=>choose(e.target.value as TalkKey)}>
            {[...kinds.filter(k=>k!=='mock'),'guardian' as const].map(k=><option key={k} value={k}>{k==='guardian'?'보호자 가입 안내':k==='invite'?'학생 가입 안내':events[k][0]}</option>)}
          </NativeSelect>

          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-semibold">{preset.title} <span className={muted}>{reviewStatus(designKey)}</span></h2>
            {!editing&&<div className="flex flex-wrap gap-2">
              <Button disabled={pending} onClick={begin}>문구 수정</Button>
              {scope==='all'&&<Button variant="outline" aria-expanded={checking} onClick={()=>setChecking(!checking)}>{checking?'검수 설정 닫기':'검수 관리'}</Button>}
            </div>}
          </div>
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
              {rule.format==='image'&&(scope==='all'?<BannerEditor key={designKey} disabled={pending} src={banner} onChange={setImageDraft}/>:<p className={muted}>이미지는 전체 공통 설정에서 관리합니다.</p>)}
      <label className="text-sm font-semibold">알림톡 문구 초안<FieldTextarea ref={bodyRef} value={rule.text} maxLength={1000} className="mt-2 block w-full rounded-xl border bg-background p-3 text-sm font-normal" rows={6} onChange={e=>editTemplate({text:e.target.value})}/></label>
      <section className="grid min-w-0 gap-2 text-sm">
        <h3 className="font-semibold">자동 입력 항목</h3>
        <p className={muted}>본문에 넣을 위치를 누르고 항목을 선택하세요. 회색 글씨는 예시예요.</p>
        <div className="flex flex-wrap gap-2">{fieldsFor(designKey).map(v=>
          <Button key={v} aria-label={v+' 추가'} type="button" variant="outline" className="min-h-11 gap-2 px-3" onClick={()=>insertField(v)}>
            + {v}<span className="text-xs font-normal text-muted-foreground">{talkSample('#{'+v+'}')}</span>
          </Button>)}</div>
      </section>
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
          <div className="flex flex-wrap items-center gap-2">{timing(kind)}</div>
          {(kind==='vocab')&&<>
            <b className="mt-2">재시험 기본 기한</b>
            <div className="flex flex-wrap items-center gap-2">수업일 기준 {deadline(kind)}</div>
            <p className={muted}>한국 시간 · 주차별로 설정한 기한이 우선해요.</p>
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
            <div hidden={!checking} className="min-w-0">
              {unedited&&<p className="mb-2 text-sm">추천 시안을 사용하려면 문구 수정 후 저장하세요.</p>}
      {scope==='all'?<ReviewPanel key={designKey+assetVersion} id={designKey} readable={canRead&&connected} selected={draft.categories?.[designKey]} onSelect={code=>setDraft({...draft,categories:{...draft.categories,[designKey]:code}})} onAsset={setBanners} review={reviews[designKey]} enabled={!unedited&&reviewEnabled&&connected} copy={copyFor(draft,designKey)} saved={copyFor(base,designKey)} legacy={rule.template}/>:<p className={muted}>검수는 공통 설정에서 관리합니다.</p>}

            </div>
            <div className={'mx-auto w-full min-w-0 max-w-[370px] xl:sticky xl:top-20 '+(editing&&!previewOnly?'hidden xl:block':'')}>
              <p className={muted}>{unedited?'추천 시안 · '+formats[preset.format]:editing?'실시간 미리보기':'저장한 문구'} · 예시 데이터</p>
              {kind==='invite'?<InvitePreview parent={editingParent} name="김민수" invitation={{student:rule.text,parent:rule.text}} button={directPortalEnabled?signupCopy.button:undefined}/>:<TalkExample scope={scope} key={designKey} id={designKey} banner={banner} rule={unedited?undefined:rule} students={reportStudents}/>}
              {rule.format==='image'&&<p className={muted}>{banner?'첨부 이미지 미리보기':'예시 이미지 · 실제 검수에는 이미지 첨부가 필요합니다.'}</p>}
              {!checking&&activeReview?.latest.reason&&scope==='all'&&<p className="text-sm text-destructive">{activeReview.latest.reason}</p>}
            </div>
          </div>
        </div>
    </section>}
    {tab===2&&<section className={panel}><div className="flex flex-wrap items-center justify-between gap-2"><h2 className="font-bold">발송 이력 · {logs.length}건</h2>
      <Button variant="outline" disabled={pending} onClick={()=>start(()=>router.refresh())}>{pending?'조회 중…':'상태 새로고침'}</Button>
      <div className="flex w-full flex-wrap gap-1">{['전체','보류','알림톡','문자','미발송','미가입','가입 완료'].map(v=><Button key={v} className="min-h-11" variant={channel===v?'secondary':'ghost'} aria-pressed={channel===v&&!onlyErrors} onClick={()=>{setChannel(v);setOnlyErrors(false)}}>{v}</Button>)}</div>
      <NativeSelect className={select} aria-label="이력 수업 필터" value={classId} onChange={e=>router.push('/notifications?view=history&classId='+e.target.value)}>
        <option value="all">전체 수업</option>{classes.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</NativeSelect>
      <Input className="w-full sm:max-w-60" aria-label="발송 이력 검색" placeholder="학생 이름, 알림 종류 검색" value={logQuery} onChange={e=>setLogQuery(e.target.value)}/>
      {(logQuery||channel!=='전체'||onlyErrors)&&<Button variant="ghost" onClick={()=>{setLogQuery('');setChannel('전체');setOnlyErrors(false)}}>검색·상태 초기화</Button>}</div>
      <p className={'my-3 '+muted}>최근 300건 기준 · 보류 건은 자동 발송되지 않습니다. <Link href="/messages" className="underline">이전 문자 내역 전체 보기</Link></p>
      {history.some(h=>h.account)&&<p className="mb-3 break-keep text-sm leading-6 text-muted-foreground">수신 완료는 솔라피의 전달 결과이며 열람 여부는 알 수 없어요. 가입 상태는 현재 계정 연결 기준이에요.</p>}
      {smsError&&<p role="alert">문자 기록을 불러오지 못했습니다. 이전 문자 내역에서 확인해 주세요.</p>}
      {logs.some(needsReview)&&<p className={muted}>실패한 건은 연락처를 확인하세요. 결과가 불명확하면 SOLAPI 내역을 먼저 확인하세요. 문자는 자동 발송되지 않아요.</p>}
      {logs.map(h=><div key={h.id} className="flex flex-wrap items-center justify-between gap-2 border-t py-3 text-sm"><div className="min-w-0 break-words">
        <b>{[h.name,title(h),classes.find(c=>c.id===h.classId)?.name].filter(Boolean).join(' · ')}</b><p className={muted}>{h.detail}</p>
        {h.reason&&h.status!=='blocked'&&<p className="text-sm text-destructive">{h.reason}</p>}
        <span className="text-xs text-muted-foreground">{new Date(h.date).toLocaleString('ko-KR',{timeZone:'Asia/Seoul'})}</span></div>
        <div className="flex flex-wrap items-center gap-2">
          <span className={'rounded-full px-3 py-1 text-xs font-semibold '+(needsReview(h)?'bg-destructive/10 text-destructive':'bg-muted')}>{deliveryLabel(h)}</span>
          {h.account&&<span className={'rounded-full border px-3 py-1 text-xs font-semibold '+(h.account==='가입 완료'?'bg-primary text-primary-foreground':'')}>{h.account}</span>}
          {needsReview(h)&&h.studentId&&<Button variant="outline" className="min-h-11" aria-label={h.name+' 연락처 확인'} onClick={()=>setContact(h.studentId)}>연락처 확인</Button>}
        </div></div>)}
      {contact&&<NoticeContact id={contact} close={()=>setContact(undefined)}/>}
      {!logs.length&&<p className="py-10 text-center text-sm text-muted-foreground">해당하는 기록이 없습니다.</p>}</section>}
    {tab===3&&<section className={panel+' grid gap-5 text-sm'}><h2 className="font-bold">발송 시간</h2>
      <label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={draft.quiet} onChange={e=>setDraft({...draft,quiet:e.target.checked})}/> 야간 알림을 오전 8시로 미루기 (21시~08시)</label>
      <Button className="min-h-11 justify-self-start" variant="outline" onClick={()=>{setTab(0);setExpandedRule('weekly')}}>주간 리포트 요일·시각 설정</Button>
      <details className="border-t">
        <summary className="cursor-pointer py-4 font-semibold">발송 방식 및 연결 상태</summary>
        <p>가입 안내를 제외한 알림톡은 수강 중인 학생 또는 해당 학생의 보호자가 계정을 연결하고 명부 번호를 인증한 경우에만 보내요. 가입 전 알림은 다시 보내지 않아요.</p>
        <p className="mt-4">카카오 · SOLAPI 발신 채널 및 API 키 · {connected?'환경변수 등록됨':'설정 필요'}</p>
      </details>
      <Link className="text-primary" href="/settings/costs">월별 비용 관리 →</Link></section>}
    <Dialog open={!!dialog} onOpenChange={v=>{if(!v&&!pending)setDialog(null)}}><DialogContent className="admin-panel max-h-[90dvh] overflow-auto">
      <DialogTitle>알림톡 · {events[kind][0]} 미리보기</DialogTitle>
      <DialogDescription>이 화면에서 설정을 저장해도 즉시 발송되지 않습니다.</DialogDescription>
        {unedited&&<p className={muted}>추천 시안 · 저장 전 예시</p>}
        {kind==='invite'?<InvitePreview parent={editingParent} name="김민수" invitation={{student:rule.text,parent:rule.text}} button={directPortalEnabled?signupCopy.button:undefined}/>:<TalkExample scope={scope} id={designKey} banner={unedited?undefined:banners[designKey]} rule={unedited?undefined:rule} students={reportStudents}/>}
        <p className={muted}>예시 화면 · {rule.student||rule.parent?[rule.student?'학생':'',rule.parent?'보호자':''].filter(Boolean).join(' + ')+' · '+plannedTime(draft,kind,clock)+' 기준 예시':'사용 안 함'}</p>
        <Button onClick={()=>{setDialog(null);setTab(1);begin()}}>알림 문구 수정</Button>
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
          <input className="size-4 accent-primary" type="checkbox" checked={active} disabled={active&&selected.length===1}
            onChange={()=>update(active?selected.filter(v=>v!==label):[...selected,label])}/>{label}
        </label>
        {active&&[-1,1].map(step=><button type="button" key={step} className="size-11 rounded-lg hover:bg-muted disabled:opacity-30"
          aria-label={label+(step<0?' 위로':' 아래로')} disabled={i+step<0||i+step>=selected.length} onClick={()=>move(i,step)}>{step<0?'↑':'↓'}</button>)}
      </div>
    })}
  </fieldset>
}
