'use client'
import { ActionControl } from '@/components/ui/interaction'
import { confirmAction } from '@/components/ui/confirm-action'

import {PendingQuestions} from '../question-center/badge'
import {AdminTour} from '@/components/course/admin-tour'

import { useRef, useState } from 'react'
import Link from 'next/link'
import { Plus, BookOpen, Calendar, Pencil, Trash2, Archive, ArchiveRestore, MoreHorizontal, Search, X } from 'lucide-react'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { ClassFormDialog } from '@/components/classes/class-form-dialog'
import { useQuery } from '@tanstack/react-query'
import { useClasses, useDeleteClass, useArchiveClass } from '@/hooks/use-classes'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog'
import { Class } from '@/lib/types'
import styles from './class-list.module.css'

function formatDate(dateStr: string) {
  return new Date(dateStr).toLocaleDateString('ko-KR', { year: 'numeric', month: 'long', day: 'numeric' })
}

export default function DashboardPage() {
  const [filter, setFilter] = useState<'active' | 'archived' | 'all'>('active')
  const [search, setSearch] = useState('')
  const searchField = useRef<HTMLInputElement>(null)
  const [archiveTarget, setArchiveTarget] = useState<Class | null>(null)
  const { data: allClasses, isLoading, isError, refetch } = useClasses(true)
  const query = search.trim().toLocaleLowerCase('ko')
  const classes = allClasses?.filter(cls =>
    (filter === 'all' || (filter === 'archived' ? !!cls.archived_at : !cls.archived_at)) &&
    (!query || `${cls.name} ${cls.description ?? ''}`.toLocaleLowerCase('ko').includes(query))
  )
  const {data:today}=useQuery<{class_id:string;id:string;display_label:string}[]>({
    queryKey:['weeks-today'],
    queryFn:async()=>{
      const response=await fetch('/api/weeks/today')
      if(!response.ok)throw new Error('오늘 수업 조회 실패')
      return response.json()
    },
    staleTime:60_000,
  })
  const lessons=Array.isArray(today)?today.flatMap(week=>{
    const course=classes?.find(item=>item.id===week.class_id&&!item.archived_at)
    return course?[{...week,name:course.name}]:[]
  }):[]
  const activeCount = allClasses?.filter(cls=>!cls.archived_at).length ?? 0
  const archiveCount = (allClasses?.length ?? 0) - activeCount
  const deleteClass = useDeleteClass()
  const archiveClass = useArchiveClass()

  const [dialogOpen, setDialogOpen] = useState(false)
  const [editTarget, setEditTarget] = useState<Class | undefined>()

  function clearSearch() {
    setSearch('')
    searchField.current?.focus()
  }

  function handleEdit(cls: Class) {
    setEditTarget(cls)
    setDialogOpen(true)
  }

  async function handleDelete(id: string) {
    if (await confirmAction('수업을 삭제하시겠습니까? 관련 데이터가 모두 삭제됩니다.')) {
      deleteClass.mutate(id)
    }
  }

  function handleCreate() {
    setEditTarget(undefined)
    setDialogOpen(true)
  }

  return (
    <div className="course-workspace">
      <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-3">
        <div>
          <h1 className="text-page leading-tight font-bold tracking-tight text-foreground">수업 목록</h1>
          {allClasses&&<p className="mt-1 text-sm tabular-nums text-muted-foreground">운영 중 {activeCount}개 · 보관 {archiveCount}개</p>}
        </div>
        <div className="flex items-center gap-1">
          <AdminTour page="list"/>
          <Button data-admin-tour="create" variant="action" className="min-h-12 px-4 font-semibold" onClick={handleCreate}>
            <Plus className="size-4" />
            수업 생성
          </Button>
        </div>
      </div>

      <PendingQuestions/>
      {lessons.length>0&&!query&&<section aria-label="오늘 수업" className="mt-5 rounded-panel bg-card p-5">
        <h2 className="text-lg font-bold">오늘 수업</h2>
        <div className="mt-2 grid gap-2 md:grid-cols-2 xl:grid-cols-3">
          {lessons.map(lesson=><Link key={lesson.id} href={'/dashboard/'+lesson.class_id+'/weeks/'+lesson.id}
            className="flex min-h-14 items-center justify-between gap-3 rounded-control bg-muted px-4 py-3 font-semibold">
            <span className="min-w-0 [overflow-wrap:anywhere]">{lesson.name}</span>
            <span className="max-w-[55%] text-right text-sm text-primary [overflow-wrap:anywhere]">{lesson.display_label} 열기</span>
          </Link>)}
        </div>
      </section>}
      <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
      <div className="relative w-full min-w-0 flex-[1_0_16rem] max-w-full sm:max-w-sm">
        <Search aria-hidden="true" className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          ref={searchField}
          data-admin-tour="search" aria-label="수업 검색"
          name="class-search"
          placeholder="수업 이름·설명 검색"
          value={search}
          onChange={event => setSearch(event.target.value)}
          className="min-h-12 border-transparent bg-card pr-12 pl-9 text-base sm:text-sm"
        />
        {search && (
          <Button variant="ghost" size="icon" className="absolute top-0 right-0 size-12" aria-label="검색어 지우기" onClick={clearSearch}>
            <X aria-hidden="true" />
          </Button>
        )}
      </div>
      <div className={`flex w-fit max-w-full flex-wrap gap-1 rounded-[18px] p-1 max-sm:w-full max-sm:[&_button]:flex-1 ${styles.statusFilter}`} role="group" aria-label="수업 상태">
        {([['active', '운영 중'], ['archived', '보관된 반'], ['all', '전체']] as const).map(([value, label]) => (
          <ActionControl key={value} type="button" aria-pressed={filter === value} onClick={() => setFilter(value)} className={`inline-flex h-11 items-center justify-center rounded-xl px-3 text-sm font-medium sm:px-4 ${styles.statusButton}`}>{label}</ActionControl>
        ))}
      </div>
      </div>
      {filter === 'archived' && <p className="mt-3 text-sm text-muted-foreground">보관한 수업의 기록을 확인하거나 운영 중으로 복원할 수 있어요.</p>}

      <p className={query?"mt-3 text-sm text-muted-foreground":"sr-only"} role="status">{!isError && !isLoading && `수업 ${classes?.length ?? 0}개`}</p>
      <div className="mt-4">
        {isError ? (
          <div className="rounded-2xl bg-[var(--share-card)] p-8 text-center"><p className="text-sm">수업을 불러오지 못했어요.</p><Button className="mt-3 min-h-11" variant="outline" onClick={() => void refetch()}>다시 시도</Button></div>
        ) : isLoading ? (
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
            {[...Array(3)].map((_, i) => (
              <div key={i} className="h-40 rounded-panel bg-card animate-pulse motion-reduce:animate-none" />
            ))}
          </div>
        ) : classes?.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-panel bg-card py-12 text-center">
            <BookOpen className="mb-3 h-10 w-10 text-[var(--share-muted2)]" />
            <p className="text-sm text-muted-foreground">{query ? '검색 결과가 없어요' : filter === 'archived' ? '보관된 반이 없어요' : '아직 운영 중인 수업이 없어요'}</p>
            <Button variant="outline" className="mt-4 min-h-11" onClick={query ? clearSearch : handleCreate} hidden={!query && filter === 'archived'}>
              {query ? '검색 초기화' : '첫 수업 만들기'}
            </Button>
          </div>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
            {classes?.map((cls) => (
              <Card key={cls.id} className={`relative min-w-0 gap-4 rounded-panel border-0 py-5 shadow-none ${styles.classCard}`}>
                <Link data-admin-tour="open" href={`/dashboard/${cls.id}`} className="absolute inset-0 z-0 cursor-pointer rounded-panel focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring active:bg-accent" aria-label={`${cls.name} 수업 열기`} />
                <CardHeader className="pointer-events-none gap-1 px-5 pr-16">
                  <CardTitle className="flex flex-wrap items-center gap-2 text-lg leading-snug">
                    <span className="min-w-0 wrap-anywhere">{cls.name}</span>
                    {cls.class_type === 'special' && (
                      <span className="rounded-full bg-[var(--share-box)] px-2 py-0.5 text-[13px] font-medium text-[var(--share-body2)]">
                        특강
                      </span>
                    )}
                    {cls.archived_at && (
                      <span className="rounded-full bg-[var(--share-box)] px-2 py-0.5 text-[13px] font-medium text-muted-foreground">
                        보관됨
                      </span>
                    )}
                  </CardTitle>
                  {cls.description && (
                    <p className="line-clamp-2 text-sm wrap-anywhere text-muted-foreground">{cls.description}</p>
                  )}
                </CardHeader>
                <CardContent className="pointer-events-none mt-auto px-5">
                  <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                    <Calendar aria-hidden className="size-4 shrink-0" />
                    <span>{formatDate(cls.start_date)} ~ {formatDate(cls.end_date)}</span>
                  </div>
                  <div className="absolute top-2 right-2 z-10">
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild><Button variant="ghost" className="pointer-events-auto h-11 w-11 cursor-pointer rounded-xl hover:bg-[var(--control-selected)] dark:hover:bg-[var(--control-selected)] data-[state=open]:bg-[var(--control-selected)]" aria-label={`${cls.name} 관리`}><MoreHorizontal className="h-5 w-5" /></Button></DropdownMenuTrigger>
                      <DropdownMenuContent align="end" className="shadow-none">
                        <DropdownMenuItem className="min-h-11" onSelect={() => handleEdit(cls)}><Pencil className="h-4 w-4" />수업 수정</DropdownMenuItem>
                        <DropdownMenuItem className="min-h-11" disabled={archiveClass.isPending} onSelect={() => setArchiveTarget(cls)}>{cls.archived_at ? <ArchiveRestore className="h-4 w-4" /> : <Archive className="h-4 w-4" />}{cls.archived_at ? '운영 중으로 복원' : '수업 보관'}</DropdownMenuItem>
                        <DropdownMenuItem className="min-h-11 text-[var(--share-red-deep)]" disabled={deleteClass.isPending} onSelect={() => handleDelete(cls.id)}><Trash2 className="h-4 w-4" />수업 삭제</DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </div>

      <Dialog open={!!archiveTarget} onOpenChange={open => { if (!open && !archiveClass.isPending) setArchiveTarget(null) }}>
        <DialogContent className="shadow-none sm:max-w-sm [&_button]:min-h-11" showCloseButton={false}>
          <DialogHeader>
            <DialogTitle>{archiveTarget?.archived_at ? '운영 중인 수업으로 복원할까요?' : '수업을 보관할까요?'}</DialogTitle>
            <DialogDescription className="pt-2 leading-6">{archiveTarget?.name}<br />{archiveTarget?.archived_at ? '수업 목록과 학생·학부모 공유 화면에서 다시 볼 수 있어요.' : '기록은 그대로 남아요. 학생·학부모 공유 화면과 단어 재시험에서는 이 반이 제외돼요.'}</DialogDescription>
          </DialogHeader>
          <div className="flex justify-end gap-2"><Button variant="outline" disabled={archiveClass.isPending} onClick={() => setArchiveTarget(null)}>취소</Button><Button disabled={archiveClass.isPending} onClick={() => {
            if (archiveTarget) archiveClass.mutate({ id: archiveTarget.id, archive: !archiveTarget.archived_at }, { onSuccess: () => setArchiveTarget(null) })
          }}>{archiveClass.isPending ? '변경 중…' : archiveTarget?.archived_at ? '복원하기' : '보관하기'}</Button></div>
        </DialogContent>
      </Dialog>
      <ClassFormDialog
        open={dialogOpen}
        onClose={() => setDialogOpen(false)}
        editTarget={editTarget}
      />
    </div>
  )
}
