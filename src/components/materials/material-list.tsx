'use client'
import { ActionControl } from '@/components/ui/interaction'
import { Input } from '@/components/ui/input'
import { paperLabel } from '@/lib/weekly-mock'
import { useState } from 'react'
import type { SavedMock } from '@/lib/weekly-mock'

type Selection = { onSelect: (materialId: string) => void; selectedId?: string; disabled?: boolean }
export function MaterialList({
  materials,
  onSelect,
  selectedId,
  disabled,
}: Selection & { materials: SavedMock[] }) {
  const [query, setQuery] = useState('')
  const normalize = (v: string) => v.toLowerCase().replace(/\s/g, '')
  const rows = materials.filter((m) =>
    normalize([m.course, m.title, paperLabel(m.paper_no, m.form)].join(' ')).includes(normalize(query)),
  )
  if (!materials.length) return <p className="text-sm text-muted-foreground">저장된 자료가 없습니다.</p>
  return (
    <div className="space-y-3">
      <Input
        type="search"
        aria-label="자료 검색"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="시즌, 제목, 회차·형 검색"
        className="h-12 w-full rounded-xl border bg-background px-3 text-sm"
      />
      {!rows.length && <p className="text-sm text-muted-foreground">검색 결과가 없습니다.</p>}
      <div className="max-h-96 divide-y overflow-y-auto">
        {rows.map((m) => (
          <ActionControl
            key={m.id}
            type="button"
            aria-pressed={selectedId === m.id}
            disabled={disabled}
            className="block min-h-12 w-full break-words py-3 text-left text-sm hover:text-primary aria-pressed:text-primary"
            onClick={() => onSelect(m.id)}
          >
            <span className="block text-xs text-muted-foreground">{m.course}</span>
            <span className="block font-semibold">
              {paperLabel(m.paper_no, m.form)} · {m.item_count}문항
            </span>
            {m.title}
          </ActionControl>
        ))}
      </div>
    </div>
  )
}
