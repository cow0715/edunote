'use client'
import { ActionControl, AlertMessage } from '@/components/ui/interaction'
import { Input } from '@/components/ui/input'

import { paperLabel } from '@/lib/weekly-mock'
import Link from 'next/link'
import { useState } from 'react'
import { useInfiniteQuery } from '@tanstack/react-query'
import type { CatalogPage } from '@/lib/materials/contracts'

export default function Catalog() {
  const [query, setQuery] = useState('')
  const list = useInfiniteQuery({
    queryKey: ['teacher-library', query],
    initialPageParam: '',
    staleTime: 0,
    gcTime: 0,
    queryFn: async ({ pageParam, signal }): Promise<CatalogPage> => {
      const params = new URLSearchParams({ kind: 'teacher_mock', q: query })
      if (pageParam) params.set('cursor', pageParam)
      const response = await fetch('/api/materials?' + params, { signal, cache: 'no-store' })
      if (!response.ok) throw new Error('자료 목록을 불러오지 못했습니다.')
      return response.json()
    },
    getNextPageParam: (page) => page.nextCursor,
  })
  const items = list.data?.pages.flatMap((page) => page.items) ?? []
  return (
    <main className="mx-auto max-w-4xl space-y-5 pb-12 text-foreground">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">통합자료실</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            시험을 열어 배점을 확정하고 수능반별로 주차를 선택하세요.
          </p>
        </div>
        <Link href="/materials?view=teacher_mock" className="inline-flex min-h-11 items-center rounded-xl bg-primary px-4 text-sm font-semibold text-primary-foreground">
          ZIP 등록 · 검토 이어하기
        </Link>
      </header>
      <form className="flex gap-2" role="search" onSubmit={(event) => {
        event.preventDefault()
        setQuery(String(new FormData(event.currentTarget).get('q') ?? '').trim())
      }}>
        <Input className="min-h-11 min-w-0 flex-1 rounded-xl border bg-card px-3" type="search" name="q" aria-label="자료 제목" placeholder="자료 제목으로 검색" maxLength={120} />
        <ActionControl className="min-h-11 rounded-xl border bg-card px-4 text-sm font-semibold">검색</ActionControl>
      </form>
      {list.isPending && <p role="status">자료를 불러오는 중입니다.</p>}
      {list.isSuccess && !items.length && (
        <p role="status" className="rounded-[20px] border bg-card p-6 text-sm text-muted-foreground">
          {query ? '제목에 검색어가 포함된 자료가 없습니다.' : '아직 승인한 자료가 없습니다. 조판한 EX2 ZIP을 등록해 주세요.'}
        </p>
      )}
      {!!items.length && (
        <ul className="divide-y overflow-hidden rounded-[20px] border bg-card">
          {items.map(({ ref, title, teacherMock: mock, counts, capabilities }) => (
            <li key={ref.id}>
              <Link className="block space-y-1 p-4 hover:bg-muted focus-visible:outline-offset-[-3px]" href={'/materials?view=teacher_mock&id=' + ref.id}>
                {mock && <span className="break-all text-sm text-muted-foreground">{mock.course} · {mock.mockKind === 'half_mock' && '하프 '}{paperLabel(mock.paperNo, mock.form, mock.mockKind)}</span>}
                <h2 className="break-all font-semibold">{title}</h2>
                <p className="text-sm text-muted-foreground">{counts.expected}문항{mock?.total != null && ' · ' + mock.total + '점'} · {capabilities?.assignCourse ? '채점 승인 완료' : '채점 승인 전'}</p>
              </Link>
            </li>
          ))}
        </ul>
      )}
      {list.isError && <AlertMessage>자료 조회에 실패했습니다. <ActionControl className="min-h-11 px-3 text-primary" onClick={() => list.isFetchNextPageError ? list.fetchNextPage() : list.refetch()}>다시 시도</ActionControl></AlertMessage>}
      {list.hasNextPage && !list.isError && <ActionControl className="min-h-11 w-full rounded-xl border bg-card" disabled={list.isFetching} onClick={() => list.fetchNextPage()}>더 보기</ActionControl>}
    </main>
  )
}
