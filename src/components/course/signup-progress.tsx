'use client'

import { useEffect, useState, type ReactNode } from 'react'
import { LoaderCircle } from 'lucide-react'
import Link from 'next/link'

export function SignupProgress({label='카카오 연결 중…'}:{label?:string}){
  return <span role="status" className="inline-flex items-center justify-center gap-2">
    <LoaderCircle aria-hidden className="size-5 motion-safe:animate-spin"/>{label}
  </span>
}

function useLeaving(){
  const [pending,set]=useState(false)
  useEffect(()=>{
    const restore=()=>set(false)
    window.addEventListener('pageshow',restore)
    const timer=pending?window.setTimeout(restore,30000):undefined
    return ()=>{window.removeEventListener('pageshow',restore);window.clearTimeout(timer)}
  },[pending])
  return [pending,()=>set(true)] as const
}

export function LoginForm({action,children}:{action:string;children:ReactNode}){
  const [pending,start]=useLeaving()
  return <form action={action} aria-busy={pending} onSubmit={event=>pending?event.preventDefault():start()}>
    <div inert={pending}>{children}</div>
    {pending&&<div className="mt-2 text-center"><SignupProgress/></div>}
  </form>
}

export function SignupLink({href,children,className,home=false}:{href:string;children:ReactNode;className:string;home?:boolean}){
  const [pending,start]=useLeaving()
  const content=pending?<SignupProgress label={home?'내 수업 여는 중…':undefined}/>:children
  if(home)return <Link href={href} className={className} aria-disabled={pending}
    onNavigate={e=>pending?e.preventDefault():start()}>{content}</Link>
  return <a href={href} className={className} referrerPolicy="no-referrer" aria-disabled={pending}
    onClick={e=>{if(pending)e.preventDefault();else if(!e.ctrlKey&&!e.metaKey&&!e.shiftKey)start()}}>{content}</a>
}
