'use client'
import { ActionControl } from '@/components/ui/interaction'
import { Input as FieldInput } from '@/components/ui/input'
import { ViewStatus } from '@/components/ui/view-status'

import { useRef, useState } from 'react'
import Link from 'next/link'
import { QuestionBadge } from '@/app/(admin)/question-center/badge'
import { NavGroup } from './nav-group'
import { cn } from '@/lib/utils'
import {
  Bell,
  MessageCircleQuestion,
  MessageSquare,
  BookOpen,
  CalendarCheck,
  ClipboardCheck,
  FileSearch,
  Search,
  X,
  FolderOpen,
  LibraryBig,
  ScanText,
  Send,
  Globe,
  Tag,
  TrendingUp,
  Users,
  UserRoundCog,
} from 'lucide-react'

const navSections = [
  {
    title: '수업 운영',
    items: [
      { href: '/dashboard', label: '수업 목록', icon: BookOpen },
      { href: '/clinic', label: '클리닉 관리', icon: CalendarCheck },
      { href: '/students', label: '학생 관리', icon: Users },
      { href: '/assistants', label: '조교 관리', icon: UserRoundCog },
    ],
  },
  {
    title: '소통 · 성적',
    items: [
      { href: '/question-center', label: '질문 관리', icon: MessageCircleQuestion },
      { href: '/messages', label: '메시지', icon: MessageSquare },
      { href: '/notifications', label: '알림 관리', icon: Bell },
      { href: '/analysis', label: '학생 현황', icon: TrendingUp },
      { href: '/mock-exams', label: '모의고사 성적표', icon: ClipboardCheck },
      { href: '/report-dispatch', label: '성적표 발송', icon: Send },
    ],
  },
  {
    title: '문항 / 자료',
    items: [
      { href: '/materials', label: '통합자료실', icon: FolderOpen },
      { href: '/exam-bank', label: '문제은행', icon: LibraryBig },
      { href: '/concept-tags', label: '문제 유형', icon: Tag },
      { href: '/text-compare', label: '시험 변형 분석', icon: FileSearch },
      { href: '/pdf-extract', label: 'PDF 텍스트 추출', icon: ScanText },
    ],
  },
  {
    title: '운영 관리',
    items: [
      { href: '/homepage', label: '홈페이지 관리', icon: Globe },
      { href: '/settings/costs', label: '비용 관리', icon: TrendingUp },
    ],
  },
]

const matches=(path:string,href:string)=>path===href||path.startsWith(href+'/')
const compact=(s:string)=>s.replace(/\s+/g,'').toLowerCase()

export function currentSection(pathname:string){
  return navSections.flatMap(section=>section.items).find(item=>matches(pathname,item.href))?.label??'EduNote'
}

export function AdminMenu({pathname,onNavigate}:{pathname:string;onNavigate?:()=>void}){
  const [term,setTerm]=useState('')
  const search=useRef<HTMLInputElement>(null)
  const query=compact(term)
  const groups=navSections.map(section=>({
    ...section,
    items:section.items.filter(item=>compact(section.title+' '+item.label).includes(query)),
  })).filter(section=>section.items.length>0)
  function reset(){
    setTerm('')
    search.current?.focus()
  }
  return <>
    <div className="relative mx-3 mb-3 flex shrink-0 items-center gap-2 rounded-control bg-[var(--share-box-on-card)] pl-3 focus-within:ring-2 focus-within:ring-ring">
      <Search aria-hidden className="size-4 shrink-0 text-muted-foreground"/>
      <FieldInput ref={search} aria-label="관리 메뉴 검색" placeholder="메뉴 검색" role="searchbox"
        value={term} onChange={event=>setTerm(event.target.value)}
        onKeyDown={event=>{if(event.key==='Escape'&&term){event.preventDefault();event.stopPropagation();reset()}}}
        className="min-h-11 w-full min-w-0 border-0 bg-transparent px-0 text-base outline-none focus-visible:ring-0 dark:bg-transparent md:text-sm"/>
      {term&&<ActionControl treatment="icon" type="button" aria-label="메뉴 검색 지우기" className="grid size-11 shrink-0 place-items-center rounded-xl" onClick={reset}>
        <X aria-hidden className="size-4"/>
      </ActionControl>}
    </div>
    <nav aria-label="백오피스" className="min-h-0 flex-1 space-y-4 md:space-y-3 overflow-y-auto overscroll-contain px-3 pb-4">
      {!groups.length&&<ViewStatus role="status" className="px-3 py-4 text-sm text-muted-foreground">일치하는 메뉴가 없어요.</ViewStatus>}
      {groups.map(section=><NavGroup key={section.title} section={section} pathname={pathname} searching={!!query}>
        {section.items.map(({href,label,icon:Icon})=>{
          const active=matches(pathname,href)
          return <Link key={href} href={href} onClick={onNavigate}
            data-admin-tour={onNavigate?undefined:href==='/students'?'students':href==='/notifications'?'alerts':undefined}
            aria-current={active?'page':undefined}
            className={cn('flex min-h-12 items-center gap-3 rounded-control px-3 py-2 text-[15px] transition-colors focus-visible:ring-2 focus-visible:ring-inset md:min-h-11',
              active?'bg-[var(--share-blue-bg)] font-bold text-[var(--share-blue-deep)]':'font-medium text-[var(--share-body2)] hover:bg-muted hover:text-foreground')}>
            <Icon aria-hidden className="size-5 shrink-0" strokeWidth={active?2.4:1.8}/>
            {label}{href==='/question-center'&&<QuestionBadge/>}
          </Link>
        })}
      </NavGroup>)}
    </nav>
  </>
}
