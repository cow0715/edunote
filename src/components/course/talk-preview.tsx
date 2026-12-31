import { ActionControl, AlertMessage } from '@/components/ui/interaction'
import { NativeSelect } from '@/components/ui/native-select'
import Image from 'next/image'
import {videoExamples} from './notice-actions'
import {autoLink,directLink,screens,videoTemplate} from '@/lib/talk-destinations'
import {useState,useTransition} from 'react'
import {noticePath} from '@/lib/notice-links'
import {BookOpen,GraduationCap,MessageCircle,Play,Users} from 'lucide-react'
import {listItems,presets,talkSample,type TalkKey} from '@/lib/talk-presets'
import {type Rule} from '@/lib/notice-center'

function Banner({id}:{id:TalkKey}){
  const Icon=id==='makeup'?Play:id==='answer'?MessageCircle:id==='guardian'?Users:GraduationCap
  const color=id==='makeup'?'#2452b9':id==='answer'?'#08746a':id==='guardian'?'#5444a1':'#194b7e'
  return <svg viewBox="0 0 400 200" className="block w-full" role="img" aria-label={presets[id].title+' 안내 이미지'}>
    <rect width="400" height="200" fill={color}/>
    <circle cx="350" cy="172" r="153" fill="white" opacity=".08"/>
    <circle cx="391" cy="28" r="113" fill="white" opacity=".09"/>
    <path d="M0 175 Q110 119 232 200 H0" fill="white" opacity=".06"/>
    <g transform="translate(258 49) rotate(9 50 50)">
      <rect y="9" width="100" height="100" rx="26" fill="#081832" opacity=".23"/>
      <rect width="100" height="100" rx="26" fill="#fff"/>
      <Icon x="21" y="21" width="58" height="58" color={color} strokeWidth={1.8} fill={id==='makeup'?color:'none'}/>
    </g>
    <path d="M242 23v26m-13-13h26M367 146v22m-11-11h22" stroke="#ffda6c" strokeWidth="5" strokeLinecap="round"/>
    <text x="28" y="76" fill="#fff" opacity=".84" fontSize="20" fontWeight="600">추지혜영어</text>
    <text x="26" y="122" fill="#fff" fontSize="34" fontWeight="800">{presets[id].title}</text>
  </svg>
}

export function TalkExample({id,rule,students=[],banner,preview,values,scope="all"}:{scope?:string;values?:Record<string,string>;preview?:{text:string;button:string};banner?:string;id:TalkKey;rule?:Rule;students?:{id:string;name:string}[]}){
  const [choice,setChoice]=useState<'student'|'parent'>('student')
  const [opening,setOpening]=useState(false)
  const [child,setChild]=useState('')
  const fixed=['invite','guardian','answer','weekly','again','absent','material','makeup','overdue'].includes(id)
  const parent=fixed?['guardian','weekly','absent','again'].includes(id):choice==='parent'
  const kind=id==='guardian'?'invite':id
  const url=rule?.buttonUrl??(id==='makeup'?videoTemplate:autoLink)
  const video=id==='makeup'&&url===videoTemplate
  const custom=!video&&kind!=='invite'&&url!==autoLink
  const href=custom?directLink(url):parent?child?reportUrl(child,kind):'':kind==='invite'?'/course?connect=1':noticePath(kind)

  const preset=presets[id]
  const format=rule?.format??(rule?.headline?'title':rule?'plain':preset.format)
  const headline=rule?.headline??preset.title
  const label=kind==='invite'?preset.button:rule?rule.buttonLabel:preset.button
  const button=!custom&&parent&&label&&['mock','vocab','overdue'].includes(id)?'자녀 시험 기록 보기':label
  const render=(text:string)=>talkSample(text,values??(id==='vocab'?{시험명:'3주차 · Day 11~15',오답수:'3'}:undefined))
  const body=preview?.text??render(rule?.text??preset.body)
  return <>
    {!values&&!preview&&button&&<div className="mx-auto mt-3 grid max-w-[370px] gap-2">
      {!fixed&&<div className="flex gap-1 rounded-xl bg-muted p-1">{(['student','parent'] as const).map(role=>
        <ActionControl type="button" key={role} aria-pressed={role===choice} onClick={()=>{setChoice(role);setOpening(false);setChild('')}} className={'min-h-10 flex-1 rounded-lg text-sm font-semibold '+(role===choice?'bg-card text-primary shadow-sm':'text-muted-foreground')}>{role==='student'?'학생용':'학부모용'}</ActionControl>)}</div>}
    </div>}
    <div className="mx-auto my-3 w-full max-w-[370px] rounded-2xl bg-[#bacee0] px-3 py-5 text-sm text-[#202020]">
    <div className="flex items-start gap-2">
      <span className="grid size-9 shrink-0 place-items-center rounded-[14px] bg-[#163764] text-white"><BookOpen size={21}/></span>
      <div className="min-w-0 flex-1"><div className="mb-1 text-[13px] font-medium">추지혜영어</div>
        <div className="overflow-hidden rounded-[12px] rounded-tl-sm bg-white shadow-sm">
          <div className="flex items-center justify-between bg-[#fee500] px-4 py-3 font-semibold">알림톡 도착<span className="text-xs font-bold">kakao</span></div>
          {format==='image'&&(banner?<Image unoptimized src={banner} width={800} height={400} alt="첨부 이미지" className="w-full"/>:<Banner id={id}/>)}
          <div className="space-y-3 px-4 py-4">
            {format==='title'&&<div className="border-b border-gray-200 pb-3"><small className="text-gray-500">추지혜영어</small><strong className="mt-1 block break-words text-xl">{render(headline)}</strong></div>}
            {format==='list'&&<><b className="block text-base">{render(headline)}</b>
              <dl className="space-y-2 border-y border-gray-200 py-3">{listItems(id,rule?.listLabels).map(([label,value])=><div className="flex justify-between gap-2" key={label}><dt className="shrink-0 text-gray-500">{label}</dt><dd className="text-right font-medium">{render(value)}</dd></div>)}</dl></>}
            <p className="whitespace-pre-wrap break-words leading-[1.55]">{body||'문구를 입력하세요.'}</p>
            {(preview||values&&button)&&<div className="rounded-md bg-[#f2f3f5] p-3 text-center font-medium">{preview?.button??button}</div>}
            {!values&&!preview&&button&&!video&&!custom&&parent&&<ActionControl type="button" aria-expanded={opening} onClick={()=>setOpening(!opening)} className="block w-full break-words rounded-md bg-[#f2f3f5] p-3 text-center font-medium hover:bg-gray-200">{button}</ActionControl>}
            {!values&&!preview&&button&&video&&<VideoPicker scope={scope} label={button}/>}
            {!values&&!preview&&button&&!video&&(custom||!parent)&&<a href={href||undefined} aria-disabled={!href} target="_blank" rel="noreferrer" className="block break-words rounded-md bg-[#f2f3f5] p-3 text-center font-medium hover:bg-gray-200 aria-disabled:opacity-50">{button}</a>}
          </div>
        </div>
      </div>
    </div>
    </div>
      {!video&&!custom&&parent&&opening&&<div className="mx-auto grid max-w-[370px] gap-2 rounded-xl border p-3 text-sm"><b>실제 리포트 열기</b><NativeSelect className="h-11 w-full rounded-xl border bg-background px-3 text-sm" aria-label="학부모 리포트 대상" value={child} onChange={e=>setChild(e.target.value)}>
        <option value="">이동할 학생을 선택하세요</option>{students.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}
      </NativeSelect>
        {child&&<a className="text-primary font-semibold" target="_blank" rel="noreferrer" href={href}>학부모 리포트 열기 ↗</a>}
        <ActionControl type="button" onClick={()=>{setOpening(false);setChild('')}}>닫기</ActionControl>
      </div>}
    {!preview&&!values&&button&&<p className="mx-auto mb-2 max-w-[370px] break-words text-xs text-muted-foreground">
      {video?'미리보기에서는 등록된 보강 영상을 선택할 수 있어요.':custom?href?'직접 연결 · '+href:'https 주소를 확인하세요.':kind==='invite'?parent?'보호자 인증 후 학부모 리포트가 열려요.':'가입 링크 발급 없이 계정 연결 화면을 열어요.':
        (parent?'보호자 · ':'학생 · ')+screens[kind][parent?2:1]}
    </p>}
  </>
}

function reportUrl(child:string,kind:string){
  return '/notifications/open?student='+encodeURIComponent(child)+'&notice='+kind
}

type Students={id:string;name:string}[]
export function LinkPreview({id,url,students,scope}:{id:Exclude<TalkKey,'invite'|'guardian'>;url:string;students:Students;scope:string}){
  const [child,setChild]=useState('')
  const external=directLink(url)
  const linkStyle='inline-flex min-h-11 items-center font-medium text-primary'
  if(id==='makeup'&&url===videoTemplate)return <div className="grid gap-2 rounded-xl bg-muted p-3">
    <p>학생과 보호자 모두 수업에 등록한 유튜브 영상으로 바로 이동해요. 매주 주소를 바꿀 필요가 없어요.</p>
    <VideoPicker scope={scope}/>
  </div>
  if(url!==autoLink)return external?<a className={linkStyle} href={external} target="_blank" rel="noreferrer">입력한 주소 열기 ↗</a>:null
  return <div className="grid gap-2 rounded-xl bg-muted p-3">
    <div className="flex flex-wrap items-center justify-between gap-x-2">
      <span>학생 · {screens[id][1]}</span>
      <a className={linkStyle} target="_blank" rel="noreferrer" href={noticePath(id)}>내 수업 열기 ↗</a>
    </div>
    {(id==='mock'||id==='vocab')&&<p className="text-xs text-muted-foreground">미리보기는 로그인한 학생의 최근 시험을 열어요. 시험 기록이 없으면 ‘시험’ 탭이 열려요.</p>}
    <div className="border-t pt-3">보호자 · {screens[id][2]}</div>
    <NativeSelect aria-label="미리 볼 학부모 리포트" className="h-11 w-full min-w-0 rounded-xl border bg-background px-2" value={child} onChange={e=>setChild(e.target.value)}>
      <option value="">{students.length?'미리 볼 학생 선택':'등록된 학생 없음'}</option>
      {students.map(row=><option key={row.id} value={row.id}>{row.name}</option>)}
    </NativeSelect>
    {child&&<a className={linkStyle} target="_blank" rel="noreferrer" href={reportUrl(child,id)}>학부모 리포트 열기 ↗</a>}
  </div>
}

function VideoPicker({scope,label}:{scope:string;label?:string}){
  const [busy,start]=useTransition()
  const [options,setOptions]=useState<Awaited<ReturnType<typeof videoExamples>>>()
  const [selected,setSelected]=useState('')
  const [error,setError]=useState(false)
  const current=options?.find(o=>o.id===selected)
  return <div className="grid min-w-0 gap-2">
    <ActionControl type="button" className="min-h-11 rounded-lg border bg-background px-2 text-foreground" disabled={busy} aria-expanded={!!options} onClick={()=>{
      if(options){setOptions(undefined);setSelected('');return}
      setError(false)
      start(async()=>{try{setOptions(await videoExamples(scope))}catch{setError(true)}})
    }}>{busy?'영상 확인 중…':label??(options?'닫기':'등록한 영상 미리보기')}</ActionControl>
    {error&&<AlertMessage>영상 목록을 불러오지 못했어요. 다시 시도해 주세요.</AlertMessage>}
    {options&&(options.length?<NativeSelect className="h-11 w-full min-w-0 rounded-xl border bg-background px-2 text-foreground" aria-label="미리 볼 영상" value={selected} onChange={e=>setSelected(e.target.value)}>
      <option value="">미리 볼 영상 선택</option>
      {options.map(row=><option key={row.id} value={row.id}>{row.label}</option>)}
    </NativeSelect>:<p role="status">최근 보강 기록에 유튜브 영상이 없어요. 수업 기록에서 유튜브 링크를 등록하세요.</p>)}
    {current&&<a href={current.url} className="py-3 font-semibold text-primary" target="_blank" rel="noreferrer">유튜브 열기 ↗</a>}
  </div>
}
