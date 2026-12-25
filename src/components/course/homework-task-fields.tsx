'use client'

import { useRef } from 'react'
import { Plus, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'

export function HomeworkTaskFields({value, onChange}: {value: string; onChange: (value: string) => void}) {
  const rows = value.split('\n')
  const container = useRef<HTMLDivElement>(null)
  function focus(index: number) {
    requestAnimationFrame(() => container.current?.querySelectorAll('input')[index]?.focus())
  }
  function add() {
    if (rows.length >= 20) return
    onChange(value + '\n')
    focus(rows.length)
  }
  return <>
    <input type="hidden" name="tasks" value={value}/>
    <div ref={container} className="grid min-w-0 gap-2">
      {rows.map((row, i) => <div key={i} className="flex min-w-0 items-center gap-2">
        <span aria-hidden className="w-5 shrink-0 text-right text-sm tabular-nums text-muted-foreground">{i+1}</span>
        <Input aria-label={'숙제 항목 '+(i+1)} value={row} maxLength={150} enterKeyHint="next"
          placeholder={['단어 암기','구문 분석','독해 과제'][i] ?? '숙제 내용'}
          className="min-h-11 min-w-0 flex-1 text-base"
          onChange={e=>onChange(rows.map((item,j)=>j===i?e.target.value:item).join('\n'))}
          onKeyDown={e=>{
            if (e.key!=='Enter' || e.nativeEvent.isComposing) return
            e.preventDefault()
            if (i+1<rows.length) focus(i+1)
            else if (row.trim()) add()
          }}/>
        <Button type="button" variant="ghost" className="size-11 shrink-0" aria-label={'숙제 항목 '+(i+1)+' 삭제'}
          disabled={rows.length===1 && !row} onClick={()=>{
            onChange(rows.filter((_,j)=>j!==i).join('\n'))
            focus(Math.max(0,Math.min(i,rows.length-2)))
          }}><X aria-hidden/></Button>
      </div>)}
      <Button type="button" variant="outline" className="min-h-11" disabled={rows.length>=20} onClick={add}>
        <Plus aria-hidden/>항목 추가
      </Button>
    </div>
  </>
}
