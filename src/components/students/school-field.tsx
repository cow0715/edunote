import { ActionControl } from '@/components/ui/interaction'
import { memo, useRef, useState } from 'react'
import { Input } from '@/components/ui/input'
import { searchSchools, uniqueSchool, type School } from '@/lib/school-directory'

type SchoolFieldProps = {
  initialName?: string
  onTeacherChange?: (name: string) => void
}

export const SchoolField = memo(function SchoolField({ initialName = '', onTeacherChange }: SchoolFieldProps) {
  const [selected, setSelected] = useState<School | undefined>(() => initialName ? uniqueSchool(initialName) : undefined)
  const [query, setQuery] = useState(selected?.label ?? initialName)
  const [limit, setLimit] = useState(10)
  const input = useRef<HTMLInputElement>(null)
  const teacher = !!onTeacherChange
  const unchanged = teacher && !selected && !!initialName && query === initialName && !uniqueSchool(initialName)
  const valid = selected || unchanged || (teacher && !query.trim())
  const results = selected || unchanged ? [] : searchSchools(query)

  function choose(school: School) {
    setSelected(school)
    setQuery(school.label)
    onTeacherChange?.(school.name)
    input.current?.focus()
  }

  return <div className="grid min-w-0 gap-1.5">
    <label htmlFor="school-search" className="font-medium">학교 (서울 고등학교)</label>
    {!teacher && <input type="hidden" name="schoolId" value={selected?.id ?? ''}/>}
    <Input ref={element => {
      input.current = element
      element?.setCustomValidity(valid ? '' : '검색 결과에서 학교를 선택해 주세요.')
    }} id="school-search" type="search" required={!teacher} autoComplete="off"
      className="min-h-11 text-base" maxLength={80} placeholder="학교명, 초성 또는 자치구 검색"
      aria-describedby="school-help" value={query}
      onChange={event => {
        const value = event.target.value
        setLimit(10)
        setQuery(value)
        setSelected(undefined)
        onTeacherChange?.(value === initialName ? initialName : '')
      }}
      onKeyDown={event => {
        if (event.key === 'Enter' && !selected && !event.nativeEvent.isComposing) {
          event.preventDefault()
          if (results.length === 1) choose(results[0])
        }
      }}/>
    <p id="school-help" role="status" className="text-xs leading-5 text-muted-foreground">
      {selected ? selected.name + ' · ' + selected.address
        : unchanged ? '기존 학교를 유지합니다. 변경하려면 검색 결과에서 선택하세요.'
        : !query.trim() ? teacher ? '학교를 모르면 비워 두세요.' : '검색 결과에서 학교를 선택해 주세요.'
        : teacher && !results.length ? '정식 학교명이나 자치구로 검색하거나 비워 두세요.'
        : !results.length ? '정식 학교명이나 자치구로 검색해 보세요. 목록에 없다면 선생님께 문의해 주세요.'
        : results.length > limit ? '학교 이름을 더 입력하거나 목록을 내려 보세요.'
        : '주소를 확인하고 학교를 선택해 주세요.'}
    </p>
    {results.length > 0 && <ul className="max-h-56 overflow-y-auto rounded-xl border divide-y">
      {results.slice(0, limit).map(school => <li key={school.id}>
        <ActionControl treatment="row" type="button" onClick={() => choose(school)}
          className="grid min-h-12 w-full gap-0.5 px-3 py-2 text-left text-sm hover:bg-muted focus-visible:bg-muted">
          <span className="font-semibold">{school.label}</span>
          <span className="text-xs break-keep text-muted-foreground">{school.name} · {school.address}</span>
        </ActionControl>
      </li>)}
      {results.length > limit && <li><ActionControl type="button" className="min-h-11 w-full text-sm font-medium text-primary" onClick={() => setLimit(limit + 10)}>더 보기 ({limit}/{results.length})</ActionControl></li>}
    </ul>}
  </div>
})
