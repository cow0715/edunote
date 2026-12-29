'use client'

import {createContext,useContext,useEffect,type ReactNode} from 'react'
import {toast} from '@/components/ui/feedback'
import type {BoardText} from './course-board'
import type {myClinic} from '@/app/course/clinic-actions'

type Snapshot = {posts:BoardText[];clinic?:Awaited<ReturnType<typeof myClinic>>['data']}
const Preview=createContext<Snapshot|null>(null)
export const usePortalPreview=()=>useContext(Preview)

export function PortalPreview({snapshot,children}:{snapshot:Snapshot;children:ReactNode}) {
  useEffect(()=>{
    function block(event:Event) {
      if(event.type!=='submit'&&!(event.target instanceof Element&&event.target.closest('a[href]')))return
      if(event.target instanceof Element&&event.target.closest('[data-preview-switch]'))return
      event.preventDefault()
      event.stopImmediatePropagation()
      const link=event.target instanceof Element?event.target.closest('a[href]'):null
      if(link instanceof HTMLAnchorElement&&event.type==='click'&&link.origin===location.origin){
        const url=new URL(location.href)
        const target=new URL(link.href)
        const task=target.pathname.match(/^\/course\/task\/(vocab|omr|homework)\/([a-f0-9-]{36})$/i)
        if(url.searchParams.get('role')==='student'){
          const next=new URLSearchParams({role:'student'})
          if(task){
            next.set('view',task[1])
            next.set('task',task[2])
          }else if(target.pathname==='/course/questions'&&!target.searchParams.has('write')){
            next.set('view','questions')
            for(const key of ['filter','page','weekId','question']){
              const value=target.searchParams.get(key)
              if(value)next.set(key,value)
            }
          }else if(target.pathname==='/course'){
            next.set('tab',target.searchParams.get('tab')??'home')
          }
          if(next.size>1){
            url.search=next.toString()
            location.assign(url)
            return
          }
        }
      }
      toast.info('미리보기에서는 링크를 열거나 제출할 수 없어요.')
    }
    const events=['click','auxclick','submit']
    events.forEach(name=>document.addEventListener(name,block,true))
    return ()=>events.forEach(name=>document.removeEventListener(name,block,true))
  },[])
  return <Preview.Provider value={snapshot}>{children}</Preview.Provider>
}
