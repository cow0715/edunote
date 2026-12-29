'use client'
import { ActionControl } from '@/components/ui/interaction'

import { useEffect,useState } from 'react'
import { Download,Share,Copy,BookOpenCheck } from 'lucide-react'
import { Dialog,DialogContent,DialogDescription,DialogHeader,DialogTitle } from '@/components/ui/dialog'

type InstallEvent=Event & {prompt:()=>Promise<void>; userChoice:Promise<{outcome:'accepted'|'dismissed'}>}
const openEvent='edunote:install-guide'
function standalone(){
  return window.matchMedia?.('(display-mode: standalone)').matches ||
    (navigator as Navigator & {standalone?:boolean}).standalone===true
}

export function StudentInstallButton(){
  return <ActionControl type="button" className="inline-flex min-h-11 items-center gap-1.5 font-semibold text-primary [@media(display-mode:standalone)]:hidden"
    onClick={()=>window.dispatchEvent(new Event(openEvent))}><Download size={16}/>설치 안내</ActionControl>
}

export function StudentInstall({studentKey,manual=false,inline=false}:{studentKey:string;manual?:boolean;inline?:boolean}){
  const [open,setOpen]=useState(false)
  const [prompt,setPrompt]=useState<InstallEvent|null>(null)
  const [message,setMessage]=useState('')
  const [busy,setBusy]=useState(false)
  const key='edunote:install:v1:'+studentKey
  useEffect(()=>{
    if('serviceWorker' in navigator && window.isSecureContext){
      void navigator.serviceWorker.register('/course/sw.js',{scope:'/course'}).catch(()=>{})
    }
    if(standalone())return
    const capture=(e:Event)=>{e.preventDefault();setPrompt(e as InstallEvent)}
    const show=()=>{setMessage('');setOpen(true)}
    const installed=()=>{
      setOpen(false)
      setPrompt(null)
      try{localStorage.setItem(key,'installed')}catch{}
    }
    window.addEventListener(openEvent,show)
    window.addEventListener('beforeinstallprompt',capture)
    window.addEventListener('appinstalled',installed)
    const timer=window.setTimeout(()=>{
      if(inline){
        show()
        try{localStorage.setItem(key,'seen')}catch{}
        return
      }
      if(manual)return
      try{if(localStorage.getItem(key))return}catch{}
      show()
    },inline?0:350)
    return ()=>{
      window.clearTimeout(timer)
      window.removeEventListener(openEvent,show)
      window.removeEventListener('beforeinstallprompt',capture)
      window.removeEventListener('appinstalled',installed)
    }
  },[key,manual,inline])
  if(!open)return null
  const ua=navigator.userAgent
  const kakao=/KAKAOTALK/i.test(ua)
  const ios=/iPad|iPhone|iPod/i.test(ua)||(/Macintosh/.test(ua)&&navigator.maxTouchPoints>1)
  const url=window.location.origin+'/course'
  const native=prompt&&!ios&&!kakao&&window.top===window.self
  const steps=kakao?[
    ios?'카톡에서 공유 또는 더보기(⋯)를 누르세요.':'카톡 오른쪽 아래 메뉴를 누르세요.',
    ios?'Safari로 열기를 선택하거나 아래 주소를 복사해 Safari에 붙여 넣으세요.':'다른 브라우저로 열기를 선택하거나 아래 주소를 복사해 Chrome에 붙여 넣으세요.',
    ios?'Safari에서 공유 → 홈 화면에 추가를 누르세요.':'Chrome 메뉴에서 홈 화면에 추가 → 설치를 누르세요.',
  ]:ios?['Safari에서 하단 또는 상단의 공유 버튼을 누르세요.','홈 화면에 추가를 선택하세요.','웹 앱으로 열기를 켜고 추가를 누르세요.']
    :/Android/i.test(ua)?['Chrome 오른쪽 위 메뉴를 누르세요.','홈 화면에 추가 또는 앱 설치를 선택하세요.','설치를 눌러 완료하세요.']
    :['Chrome 또는 Edge에서 ‘내 수업’을 여세요.','주소창의 설치 아이콘 또는 브라우저 메뉴에서 앱 설치를 선택하세요.']
  function close(){
    try{localStorage.setItem(key,'seen')}catch{}
    setOpen(false)
  }
  async function install(){
    if(!prompt||busy)return
    setBusy(true)
    try{
      await prompt.prompt()
      if((await prompt.userChoice).outcome==='accepted')close()
    }catch{setMessage('브라우저 메뉴에서 직접 설치할 수 있어요.')}
    finally{setPrompt(null);setBusy(false)}
  }
  async function copy(){
    try{await navigator.clipboard.writeText(url);setMessage('내 수업 주소를 복사했어요.')}
    catch{setMessage(url)}
  }
  const instructions=<>
      {!native&&<div className="rounded-2xl bg-muted p-4 text-sm">
        {kakao&&<p className="mb-3 font-bold">카카오톡에서는 먼저 외부 브라우저로 열어 주세요.</p>}
        <ol className="grid gap-3">{steps.map((step,i)=><li className="flex gap-2" key={step}>
          <b className="grid size-5 shrink-0 place-items-center rounded-full bg-background text-xs text-primary">{i+1}</b>
          <span>{ios&&!kakao&&i===0&&<Share className="mr-1 inline" size={15}/>}{step}</span>
        </li>)}</ol>
        {kakao&&<p className="mt-3 text-xs text-muted-foreground">다른 브라우저에서는 카카오 로그인이 다시 필요할 수 있어요.</p>}
      </div>}
      {message&&<p className="select-text break-all text-sm" role="status">{message}</p>}
      {native&&<ActionControl treatment="primary" disabled={busy} className="min-h-12 rounded-xl bg-primary font-bold text-primary-foreground" onClick={install}>앱 설치하기</ActionControl>}
      {kakao&&<ActionControl treatment="primary" className="flex min-h-12 items-center justify-center gap-2 rounded-xl bg-primary font-bold text-primary-foreground" onClick={copy}><Copy size={16}/>내 수업 주소 복사</ActionControl>}

  </>
  if(inline)return <section className="grid min-w-0 gap-3 text-sm">
    <h2 className="flex items-center gap-2 text-base font-bold"><Download size={18}/>홈 화면에 ‘내 수업’ 추가</h2>
    <p className="text-muted-foreground">다음 시험 때 아이콘으로 바로 들어올 수 있어요. 지금은 설치 없이 수업을 시작해도 돼요.</p>
    {instructions}
  </section>
  return <Dialog open onOpenChange={value=>{if(!value)close()}}>
    <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-[380px] [&>[data-slot=dialog-close]]:right-1.5 [&>[data-slot=dialog-close]]:top-1.5 [&>[data-slot=dialog-close]]:grid [&>[data-slot=dialog-close]]:size-11 [&>[data-slot=dialog-close]]:place-items-center">
      <div className="grid size-12 place-items-center rounded-2xl bg-primary text-primary-foreground"><BookOpenCheck size={26}/></div>
      <DialogHeader className="text-left">
        <DialogTitle className="text-xl font-extrabold">홈 화면에 ‘내 수업’ 추가</DialogTitle>
        <DialogDescription>아이콘을 누르면 이번 주 시험과 숙제를 바로 확인할 수 있어요.</DialogDescription>
      </DialogHeader>
      {instructions}
      <ActionControl treatment="surface" className="min-h-11 rounded-xl bg-secondary text-sm font-bold" onClick={close}>지금은 웹으로 계속하기</ActionControl>
    </DialogContent>
  </Dialog>
}
