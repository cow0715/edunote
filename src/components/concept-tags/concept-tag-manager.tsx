'use client'
import { ActionControl, AlertMessage } from '@/components/ui/interaction'
import { NativeSelect } from '@/components/ui/native-select'

import { useState, type FormEvent } from 'react'
import { Archive, ChevronDown, Pencil, Plus, Search, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import type { ConceptCategory, ConceptTag } from '@/lib/types'
import {
  useConceptCategories, useConceptTags, useSaveConceptCategory, useSaveConceptTag,
} from '@/hooks/use-concept-tags'

type Edit =
  | { kind: 'area'; area?: ConceptCategory }
  | { kind: 'type'; area: ConceptCategory; tag?: ConceptTag }

const normalize = (name: string) => name.replace(/\s+/g, '').toLowerCase()
const nextOrder = (rows: { sort_order: number }[]) => Math.max(-1, ...rows.map(row => row.sort_order)) + 1

function NameEditor({ edit, areas, tags, onSaved, onCancel }: {
  edit: Edit
  areas: ConceptCategory[]
  tags: ConceptTag[]
  onSaved: (areaId: string) => void
  onCancel: () => void
}) {
  const saveArea = useSaveConceptCategory()
  const saveTag = useSaveConceptTag()
  const original = edit.kind === 'area' ? edit.area : edit.tag
  const [name, setName] = useState(original?.name ?? '')
  const [areaId, setAreaId] = useState(edit.area?.id ?? '')
  const targetTags = tags.filter(tag => tag.concept_category_id === areaId)
  const label = edit.kind === 'area' ? '영역' : '유형'
  const moved = edit.kind === 'type' && areaId !== edit.area.id
  const duplicate = (edit.kind === 'area' ? areas : targetTags).some(row =>
    row.id !== original?.id && normalize(row.name) === normalize(name))
  const changed = moved || name.trim() !== original?.name
  const pending = saveArea.isPending || saveTag.isPending
  const error = saveArea.error ?? saveTag.error
  const valid = !pending && !duplicate && changed && !!name.trim()

  function submit(event: FormEvent) {
    event.preventDefault()
    if (!valid) return
    if (edit.kind === 'area') {
      saveArea.mutate({
        id: edit.area?.id, name: name.trim(), sort_order: edit.area?.sort_order ?? nextOrder(areas),
      }, { onSuccess: area => onSaved(area.id) })
    } else {
      saveTag.mutate({
        id: edit.tag?.id, name: name.trim(), concept_category_id: areaId,
        sort_order: moved || !edit.tag ? nextOrder(targetTags) : edit.tag.sort_order,
      }, { onSuccess: () => onSaved(areaId) })
    }
  }

  return <form onSubmit={submit} className="grid gap-3 rounded-xl bg-[var(--share-box)] p-3"
    onKeyDown={event => {
      if (event.key === 'Escape' && !event.nativeEvent.isComposing && !pending) onCancel()
    }}>
    <div className="grid gap-3 sm:grid-flow-col sm:auto-cols-fr">
      <label className="grid min-w-0 gap-1.5 text-[13px] font-semibold">
        {label} 이름
        <Input autoFocus maxLength={40} disabled={pending} value={name} placeholder={label + ' 이름 입력'}
          className="h-11 font-normal" aria-invalid={duplicate}
          onChange={event => setName(event.target.value)}/>
      </label>
      {edit.kind === 'type' && edit.tag && <label className="grid min-w-0 gap-1.5 text-[13px] font-semibold">
        소속 영역
        <NativeSelect value={areaId} onChange={event => setAreaId(event.target.value)} disabled={pending}
          className="h-11 w-full min-w-0 rounded-xl border border-input bg-[var(--share-box-on-card)] px-2 text-base font-normal md:text-sm">
          {areas.map(area => <option key={area.id} value={area.id}>{area.name}</option>)}
        </NativeSelect>
      </label>}
    </div>
    {(duplicate || error) && <AlertMessage className="text-sm text-[var(--share-red-deep)]">
      {duplicate ? (edit.kind === 'area' ? '이미 사용 중인 영역 이름이에요.' : '이 영역에 같은 이름의 유형이 있어요.') : error?.message}
    </AlertMessage>}
    {moved && <p className="text-[13px] text-[var(--share-body2)]">이 유형을 사용한 모의고사도 새 영역으로 집계돼요.</p>}
    <div className="flex justify-end gap-2">
      <Button type="button" variant="ghost" className="h-11" disabled={pending} onClick={onCancel}>취소</Button>
      <Button type="submit" className="h-11" disabled={!valid}>{pending ? '저장 중…' : '저장'}</Button>
    </div>
  </form>
}

function ArchivedTypes({ areas, tags }: { areas: ConceptCategory[]; tags: ConceptTag[] }) {
  if (!areas.length && !tags.length) return null
  const byArea = areas.map(area => ({
    id: area.id, name: area.name, types: tags.filter(tag => tag.concept_category_id === area.id),
  }))
  const other = tags.filter(tag => !areas.some(area => area.id === tag.concept_category_id))
  if (other.length) byArea.push({id: 'other', name: '영역 미지정', types: other})
  return <details className="group text-sm text-[var(--share-body2)]">
    <summary className="flex min-h-12 cursor-pointer list-none items-center gap-2 rounded-xl px-2">
      <Archive className="size-4" aria-hidden="true"/>
      <span className="font-semibold">기존 내신 유형 {tags.length}개</span>
      <span className="text-xs">읽기 전용</span>
      <ChevronDown className="ml-auto size-4 group-open:rotate-180" aria-hidden="true"/>
    </summary>
    <div className="space-y-3 px-2 pb-4">
      <p>이전 내신 성적과 연결된 분류예요. 수능 모의고사에는 사용하지 않아요.</p>
      {byArea.map(area => <div key={area.id}>
        <h3 className="font-semibold text-foreground">{area.name}</h3>
        <p className="mt-1 leading-relaxed">{area.types.map(t => t.name).join(' · ') || '등록된 유형이 없어요.'}</p>
      </div>)}
    </div>
  </details>
}

export function ConceptTagManager() {
  const categories = useConceptCategories('all')
  const tagList = useConceptTags('all')
  const [expanded, setExpanded] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [edit, setEdit] = useState<Edit | null>(null)

  if (categories.isLoading || tagList.isLoading) {
    return <div role="status" className="rounded-panel bg-card p-5 text-sm text-muted-foreground">문제 유형을 불러오고 있어요.</div>
  }

  if (!categories.data || !tagList.data) {
    return <AlertMessage as="div" className="flex flex-wrap items-center justify-between gap-3 rounded-panel bg-card p-5 text-sm">
      문제 유형을 불러오지 못했어요.
      <Button type="button" className="h-11" onClick={() => { void categories.refetch(); void tagList.refetch() }}>다시 불러오기</Button>
    </AlertMessage>
  }

  const areas = categories.data.filter(area => area.exam_scope === 'csat')
  const tags = tagList.data.filter(tag => tag.exam_scope === 'csat')
  const keyword = normalize(query)
  const rows = areas.map(area => ({
    area, types: tags.filter(tag => tag.concept_category_id === area.id),
  })).filter(({area, types}) => normalize(area.name).includes(keyword) || types.some(tag => normalize(tag.name).includes(keyword)))

  const editor = edit && <NameEditor edit={edit} areas={areas} tags={tags} onCancel={() => setEdit(null)}
    onSaved={id => { setEdit(null); setQuery(''); setExpanded(id) }}/>

  return <section className="space-y-3 [overflow-wrap:anywhere]" aria-label="수능 문제 유형 관리">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 className="text-[15px] font-extrabold tabular-nums">수능 영역 {areas.length}개 <span className="font-medium text-muted-foreground">· 유형 {tags.length}개</span></h2>
      <Button type="button" className="h-11" disabled={!!edit} onClick={() => setEdit({kind:'area'})}>
        <Plus aria-hidden="true"/>영역 추가
      </Button>
    </div>
    {edit?.kind === 'area' && !edit.area && editor}
    {areas.length > 0 && <div className="relative">
      <Search className="absolute left-3 top-3.5 size-4 text-muted-foreground" aria-hidden="true"/>
      <Input aria-label="영역 또는 유형 검색" placeholder="영역 또는 유형 검색" value={query}
        disabled={!!edit} onChange={event => setQuery(event.target.value)} className="h-11 px-10"/>
      {query && <Button type="button" variant="ghost" size="icon" aria-label="검색어 지우기"
        disabled={!!edit} className="absolute right-0 top-0 size-11" onClick={() => setQuery('')}><X/></Button>}
    </div>}
    <div className="divide-y divide-[var(--share-line-strong)] rounded-panel bg-card px-4 sm:px-5">
      {rows.map(({area, types}) => {
        const open = expanded === area.id
        const editing = edit?.area?.id === area.id
        return <div key={area.id}>
          <h3>
            <ActionControl type="button" aria-expanded={open} aria-label={area.name + ' 유형 ' + types.length + '개'}
              disabled={!!edit} onClick={() => setExpanded(open ? null : area.id)}
              className="flex min-h-16 w-full items-center gap-3 rounded-xl py-3 text-left focus-visible:outline-ring">
              <span className="min-w-0 flex-1 space-y-1">
                <span className="block text-[15px] font-bold">{area.name} <span className="ml-1 text-xs font-medium text-muted-foreground tabular-nums">{types.length}개</span></span>
                {!open && <span className="line-clamp-2 text-[13px] font-medium leading-5 text-[var(--share-body2)]">
                  {types.map(t => t.name).join(' · ') || '등록된 유형이 없어요.'}
                </span>}
              </span>
              <ChevronDown aria-hidden="true" className={'size-4 shrink-0 text-muted-foreground motion-safe:transition-transform ' + (open ? 'rotate-180' : '')}/>
            </ActionControl>
          </h3>
          {open && <div className="space-y-2 pb-4">
            {editing && edit.kind === 'area' ? editor : <div className="flex flex-wrap gap-2">
              <Button type="button" className="h-11" disabled={!!edit} onClick={() => setEdit({kind:'type', area})}><Plus/>유형 추가</Button>
              <Button type="button" variant="ghost" className="h-11" disabled={!!edit} onClick={() => setEdit({kind:'area', area})}>영역 이름 수정</Button>
            </div>}
            {editing && edit.kind === 'type' && !edit.tag && editor}
            {types.length > 0 && <ul className="divide-y divide-[var(--share-line)] rounded-xl bg-[var(--share-box-on-card)] px-3">
              {types.map(tag => <li key={tag.id} className="py-1">
                {editing && edit.kind === 'type' && edit.tag?.id === tag.id ? editor :
                  <div className="flex min-h-11 items-center justify-between gap-2 text-sm">
                    <span className="min-w-0">{tag.name}</span>
                    <Button type="button" variant="ghost" className="h-11 px-2 text-[13px] text-[var(--share-body2)]"
                      aria-label={tag.name + ' 수정'} disabled={!!edit} onClick={() => setEdit({kind:'type', area, tag})}>
                      <Pencil className="size-3.5" aria-hidden="true"/>수정
                    </Button>
                  </div>}
              </li>)}
            </ul>}
          </div>}
        </div>
      })}
      {!rows.length && <p className="py-5 text-sm text-muted-foreground">
        {areas.length ? '일치하는 영역이나 유형이 없어요.' : '영역을 추가하고 그 안에 문제 유형을 등록하세요.'}
      </p>}
    </div>
    <ArchivedTypes areas={categories.data.filter(area => area.exam_scope !== 'csat')}
      tags={tagList.data.filter(tag => tag.exam_scope !== 'csat')}/>
  </section>
}
