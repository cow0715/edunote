'use client'
import { Input as FieldInput } from '@/components/ui/input'
import { NativeSelect } from '@/components/ui/native-select'
import {useMemo,useRef,useState} from 'react'
import {useSettingsEditState} from '@/components/grade/settings-edit-state'
import {examControl,typeOptions} from './exam-key-form'
import {ActionForm} from './action-form'
import {Button} from '@/components/ui/button'
import {X} from 'lucide-react'
import {Dialog,DialogClose,DialogContent,DialogDescription,DialogHeader,DialogTitle,DialogTrigger} from '@/components/ui/dialog'
import {gradeCourseAttempt,type CourseItem} from '@/lib/course-exam'
import {classifyCourseItems,type CourseTag} from '@/lib/course-taxonomy'
import {courseOmrLayout} from '@/lib/course-omr'
import {courseOmrPrintHtml,printCourseOmr} from '@/lib/course-omr-print'
import type {WeekPolicy} from '@/lib/week-policy'

type Scope={classId:string;weekId:string}

export function WeekDialogHeader({children,disabled=false}:{children:React.ReactNode;disabled?:boolean}){
 return <DialogHeader className="sticky top-0 z-10 -mr-2 flex-row items-center justify-between bg-popover pt-2 text-left">
   <DialogTitle className="min-w-0 [overflow-wrap:anywhere]">{children}</DialogTitle>
   <DialogClose asChild>
     <Button type="button" variant="ghost" size="icon" className="size-11" aria-label="닫기" disabled={disabled}><X aria-hidden/></Button>
   </DialogClose>
 </DialogHeader>
}

export function Policy({scope,value,date,kind,legacyMock=[],now=0,caption}:{caption?:string;now?:number;kind?:'mock'|'vocab';legacyMock?:boolean[];scope:Scope;value:WeekPolicy|null;date:string|null}){
 const [open,setOpen]=useState(false)
 const [saving,setSaving]=useState(false)
 const initial={...(value??{mock:'open',vocab:'open',parent:'open'}),...(kind?{[kind]:!value||value[kind]==='open'||(value[kind].includes('T')&&Date.parse(value[kind])<=now)?'ended':'open'}:{})}
 const mixed=!value&&legacyMock.includes(false)
 const short=kind&&!value?.lockAt&&!mixed&&!['mock','vocab','parent'].some(k=>initial[k as 'mock'|'vocab'|'parent'].includes('T'))
 const action=kind&&initial[kind]==='ended'?'입력 마감하기':kind&&value?.[kind]==='ended'?'입력 다시 열기':'입력 열기'
 return <Dialog open={open} onOpenChange={next=>{if(!saving)setOpen(next)}}><DialogTrigger asChild><Button variant={caption?'action':kind?'default':'outline'} size="sm" className="min-h-11 px-2.5 text-[13px] font-semibold max-[360px]:px-1.5" aria-label={caption??(kind?(kind==='mock'?'모의고사':'단어 시험')+' '+action:'입력·공개 설정')}>{caption??(kind?action:'기한·공개 설정')}</Button></DialogTrigger>
 <DialogContent showCloseButton={false} className="max-h-[90dvh] overflow-y-auto overscroll-contain pt-0 max-sm:px-4" aria-describedby={undefined}><WeekDialogHeader disabled={saving}>{kind?(kind==='mock'?'모의고사':'단어 시험')+(initial[kind]==='ended'?' 입력 마감':' 입력 열기'):'학습 기한과 공개 설정'}</WeekDialogHeader>
 <p className="text-sm text-muted-foreground">{date} · 한국 시간 기준입니다. 입력 마감 후에도 보완할 수 있고, 최종 종료부터 학생 제출이 잠겨요.</p>
 {mixed&&<p className="text-sm">저장하면 두 시험에 같은 학부모 공개 기준이 적용됩니다. {mixed&&'현재 비공개인 모의고사가 있어요. 공개 범위를 직접 선택해 주세요.'}</p>}
 <ActionForm onPendingChange={setSaving} fields={{...scope,op:'weekPolicy',previousPolicy:JSON.stringify(value??null)}} label={short?(initial[kind]==='ended'?'입력 마감 확인':'입력 열기 확인'):'설정 저장'} onSaved={()=>setOpen(false)}>
 {short&&<p className="text-sm">{initial[kind]==='ended'?'학생이 새로 제출할 수 없게 됩니다.':'학생이 지금부터 제출할 수 있습니다.'} {initial.parent==='after'&&[initial.mock,initial.vocab].every(v=>v==='ended'||v==='off')?'실시 시험이 모두 마감되어 학부모에게 성적이 공개됩니다.':initial.parent==='after'?'실시 시험이 모두 마감될 때까지 학부모에게 성적이 보이지 않습니다.':'학부모 공개 범위는 유지됩니다.'}</p>}
 {(['mock','vocab','parent'] as const).map((k,i)=>short?<input type="hidden" key={k} name={k} value={initial[k]}/>:<Mode key={k} name={k} title={['모의고사 답안','단어시험 결과','학부모 성적'][i]} initial={mixed&&k==='parent'?'':initial[k]}/>)}
 <fieldset hidden={!!short} className="grid min-w-0 gap-3 border-t pt-4">
   <legend className="font-semibold">주차 학습 기한</legend>
   <p className="text-sm text-muted-foreground">빈칸은 제한 없음이에요. 최초 제출과 보완 기한 이후에도 제출할 수 있어요. 최종 종료는 시험·복습·학생 직접 제출 과제를 모두 잠가요. 시각을 지우면 종료를 해제해요.</p>
   {(['firstDue','followDue','lockAt'] as const).map((key,i)=><label key={key} className="grid min-w-0 gap-1 text-sm font-medium">{['최초 제출 기한','보완 기한','최종 종료'][i]}
     <FieldInput type="datetime-local" className="min-h-11 min-w-0 w-full text-base" name={key} min={date?date+'T00:00':undefined} defaultValue={value?.[key]?.slice(0,16)??''}/>
   </label>)}
   <p className="text-sm text-muted-foreground">한 종류만 진행하면 나머지는 미실시로 설정하세요. 기한을 저장해도 독촉 알림은 예약되지 않아요.</p>
 </fieldset>
 </ActionForm></DialogContent></Dialog>
}
function Mode({name,title,initial}:{name:string;title:string;initial:string}){
 const [mode,set]=useState(initial.includes('T')?'time':initial)
 return <div className="grid gap-2 py-2"><label className="grid gap-1 text-sm font-medium">{title}
 <NativeSelect required name={name} className="h-11 min-w-0 rounded-xl border bg-background px-3 text-base sm:text-sm" value={mode} onChange={e=>set(e.target.value)}>
 {!initial&&<option disabled value="">공개 범위 선택</option>}<option value="closed">{name==='parent'?'비공개':'입력 전'}</option><option value="open">{name==='parent'?'공개':'입력 열기'}</option>
 {name==='parent'?<option value="after">실시 시험 마감 시</option>:<><option value="ended">입력 마감</option><option value="off">미실시</option></>}<option value="time">수업일 시각 예약</option></NativeSelect></label>
 {mode==='time'&&<FieldInput required type="time" aria-label={title+' 예약 시각'} className="h-11 min-w-0 rounded-xl border px-3 text-base sm:text-sm" name={name+'Time'} defaultValue={initial.slice(11,16)}/>}</div>
}
export function OmrSheet({size}:{size:number}){
 const layout=courseOmrLayout(size)
 const [blocked,setBlocked]=useState(false)
 if(!layout)return null
 return <Dialog onOpenChange={()=>setBlocked(false)}>
   <DialogTrigger asChild><Button variant="outline" className="min-h-11">OMR 미리보기 · 인쇄 ({layout.range})</Button></DialogTrigger>
   <DialogContent className="max-h-[92dvh] overflow-y-auto">
     <DialogHeader>
       <DialogTitle>{layout.title} · {layout.range}</DialogTitle>
       <DialogDescription>{size===45&&'듣기 1~17번은 학생 앱에서 직접 입력하세요. '}A4 세로, 실제 크기(100%)로 인쇄하세요. 사진으로 답안을 읽으려면 네 모서리의 검은 표시가 모두 보여야 해요.</DialogDescription>
     </DialogHeader>
     <div className="mx-auto aspect-[210/297] w-full max-w-[36dvh] overflow-hidden rounded-lg border" ref={element=>{
       if(!element)return
       const observer=new ResizeObserver(([entry])=>{
         element.style.setProperty('--scale',String(entry.contentRect.width/(210*96/25.4)))
       })
       observer.observe(element)
       return ()=>observer.disconnect()
     }}>
       <iframe title={layout.title+' 미리보기'} sandbox="" tabIndex={-1} className="pointer-events-none h-[297mm] w-[210mm] origin-top-left scale-[var(--scale)] border-0" srcDoc={courseOmrPrintHtml(layout)}/>
     </div>
     {blocked&&<p role="alert" className="text-sm">인쇄 창을 열 수 없어요. 팝업을 허용해 주세요.</p>}
     <Button className="min-h-12" onClick={()=>setBlocked(!printCourseOmr(layout))}>A4 답안지 인쇄</Button>
   </DialogContent>
 </Dialog>
}

export function Correction({scope,exam,items,tags,rows}:{scope:Scope;exam:string;items:CourseItem[];tags:CourseTag[];rows:{name:string;answers:number[]}[]}){
 const [open,setOpen]=useState(false)
 const [discard,setDiscard]=useState(false)
 const [saving,setSaving]=useState(false)
 const [preview,setPreview]=useState(false)
 const [snapshot,setSnapshot]=useState({items,initial:items})
 const [draft,setDraft]=useState(items)
 const [notice,setNotice]=useState('')
 const returnFocus=useRef<HTMLElement|null>(null)
 const reviewButton=useRef<HTMLButtonElement>(null)
 const reviewSummary=useRef<HTMLParagraphElement>(null)
 const options=useMemo(()=>open?typeOptions(tags):null,[open,tags])
 const changed=draft.filter((q,i)=>{
   const original=snapshot.initial[i]
   return q.answer!==original.answer||q.points!==original.points||q.tagId!==original.tagId||q.type!==original.type
 }).length
 useSettingsEditState('exam-correction-'+exam,open&&changed>0,saving)
 const missing=draft.filter(q=>tags.length?!tags.some(t=>t.id===q.tagId):!q.type.trim()).length
 const total=draft.reduce((n,t)=>n+t.points,0)
 const invalidTotal=draft.length===45&&total!==100
 const disabled=!changed||missing>0||invalidTotal
 const changes=preview?rows.map(r=>({...r,old:gradeCourseAttempt(snapshot.items,r.answers),next:gradeCourseAttempt(draft,r.answers)}))
   .filter(r=>r.old.score!==r.next.score||r.old.total!==r.next.total):[]

 function changeOpen(next:boolean){
   if(saving)return
   if(next){
     // Keep the version sent for conflict checking in sync with the visible draft.
     const initial=classifyCourseItems(items,tags)
     setSnapshot({items,initial})
     setDraft(initial)
     setPreview(false)
     setNotice('')
   }else if(changed){
     returnFocus.current=document.activeElement instanceof HTMLElement?document.activeElement:null
     setDiscard(true)
     return
   }
   setOpen(next)
 }
 function changePreview(next:boolean){
   setPreview(next)
   requestAnimationFrame(()=>{(next?reviewSummary:reviewButton).current?.focus()})
 }
 return <div className="flex min-w-0 flex-wrap gap-2">
 <Dialog open={open} onOpenChange={changeOpen}>
   <DialogTrigger asChild><Button variant="outline" size="sm" className="min-h-11">정답·배점·유형 수정</Button></DialogTrigger>
   <DialogContent showCloseButton={false} aria-describedby={undefined} className="max-h-[90dvh] grid-cols-1 overflow-y-auto overscroll-contain scroll-pt-16 scroll-pb-28 pt-0 pb-2 max-sm:px-4 sm:max-w-2xl">
     <WeekDialogHeader disabled={saving}>{preview?'재채점 결과 확인':'정답·배점·유형 수정'}</WeekDialogHeader>
     <ActionForm fields={{...scope,op:'correctKey',exam,before:JSON.stringify(snapshot.items),size:String(draft.length)}}
       hideSubmit={!preview} label="변경 확정 및 재채점" disabled={disabled} onPendingChange={setSaving}
       onSaved={message=>{setNotice(message);setOpen(false);setPreview(false)}}>
       <div hidden={preview}>
         {draft.map((q,i)=>{
           const patch=(v:Partial<CourseItem>)=>setDraft(prev=>prev.map((r,j)=>j===i?{...r,...v}:r))
           return <div key={i} className="grid grid-cols-[2rem_minmax(0,1fr)_minmax(0,1fr)] items-center gap-2 border-b py-2 text-sm sm:grid-cols-[2rem_4rem_4rem_minmax(0,1fr)]">
             <span className="row-span-2 text-center tabular-nums sm:row-span-1">{i+1}번</span>
             <NativeSelect className={examControl} aria-label={i+1+'번 정답'} name={'answer'+i} value={q.answer} onChange={e=>patch({answer:+e.target.value})}>
               {[1,2,3,4,5].map(n=><option key={n} value={n}>{'①②③④⑤'[n-1]}</option>)}
             </NativeSelect>
             <NativeSelect className={examControl} aria-label={i+1+'번 배점'} name={'points'+i} value={q.points} onChange={e=>patch({points:+e.target.value})}>
               <option value="2">2점</option><option value="3">3점</option>
             </NativeSelect>
             <div className="col-span-2 min-w-0 sm:col-span-1">
               {tags.length?<NativeSelect required className={examControl} aria-label={i+1+'번 유형'} name={'tagId'+i} value={q.tagId??''} onChange={e=>patch({tagId:e.target.value||undefined})}>
                 <option value="">유형 선택</option>{options}
               </NativeSelect>:<FieldInput required className={examControl} aria-label={i+1+'번 유형'} name={'type'+i} value={q.type} maxLength={40} onChange={e=>patch({type:e.target.value})}/>}
             </div>
           </div>
         })}
         <div className="sticky bottom-0 grid gap-2 bg-popover py-3 text-sm">
           <p role="status" className="tabular-nums">{changed?changed+'문항 변경':'변경 없음'} · 총 {total}점{missing>0&&' · 유형 미선택 '+missing+'문항'}{invalidTotal&&' · 배점 합계를 100점으로 맞춰 주세요.'}</p>
           <Button ref={reviewButton} className="min-h-11" type="button" disabled={disabled} onClick={()=>changePreview(true)}>변경 결과 확인</Button>
         </div>
       </div>
       {preview&&<>
         <p ref={reviewSummary} tabIndex={-1} className="font-semibold">제출 {rows.length}명 중 {changes.length}명 점수 변경</p>
         <p className="text-sm">재채점하면 학부모 공개가 중단됩니다. 정답이 바뀌어 새로 틀린 문항은 복습률에 반영됩니다.</p>
         {changes.map((r,i)=><p key={i} className="flex flex-wrap justify-between gap-2 border-b py-2 text-sm tabular-nums [overflow-wrap:anywhere]">
           <span>{r.name}</span><span>{r.old.score}/{r.old.total} → {r.next.score}/{r.next.total}</span>
         </p>)}
         <Button className="min-h-11" type="button" variant="outline" disabled={saving} onClick={()=>changePreview(false)}>다시 수정</Button>
       </>}
     </ActionForm>
   </DialogContent>
 </Dialog>
 <Dialog open={discard} onOpenChange={setDiscard}>
   <DialogContent showCloseButton={false} className="max-sm:px-4 sm:max-w-sm" onCloseAutoFocus={event=>{
     event.preventDefault()
     if(returnFocus.current?.isConnected)returnFocus.current.focus({preventScroll:true})
   }}>
     <DialogHeader>
       <DialogTitle>변경사항을 버릴까요?</DialogTitle>
       <DialogDescription>저장하지 않은 {changed}문항의 수정 내용이 사라집니다.</DialogDescription>
     </DialogHeader>
     <div className="grid gap-2 sm:grid-cols-2">
       <Button type="button" className="min-h-11" variant="outline" onClick={()=>setDiscard(false)}>계속 편집</Button>
       <Button type="button" className="min-h-11" variant="destructive" onClick={()=>{setDiscard(false);setOpen(false);setPreview(false)}}>버리고 닫기</Button>
     </div>
   </DialogContent>
 </Dialog>
 {notice&&<p role="status" className="basis-full text-sm">{notice}</p>}
 </div>
}
