'use client'
import { schoolLabel, schoolSearchText } from '@/lib/school-directory'
import {useState} from 'react'
import {useQueryClient} from '@tanstack/react-query'
import {toast} from 'sonner'
import {Dialog,DialogContent,DialogTitle,DialogDescription} from '@/components/ui/dialog'
import {Button} from '@/components/ui/button'
import {Input} from '@/components/ui/input'
import {Textarea} from '@/components/ui/textarea'
import {checkRoster,columns,parseRoster} from '@/lib/student-batch'
import type {StudentWithEnrollments} from '@/lib/types'

export function RosterBatch({students,classes,close}:{students:StudentWithEnrollments[],classes:{id:string;name:string}[],close:()=>void}){
  const qc=useQueryClient()
  const [mode,setMode]=useState<'create'|'assign'>('create')
  const [text,setText]=useState('')
  const [group,setGroup]=useState('')
  const [date,setDate]=useState(()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Seoul'}).format(new Date()))
  const [search,setSearch]=useState('')
  const [ids,setIds]=useState<string[]>([])
  const [confirmed,setConfirmed]=useState(false)
  const [review,setReview]=useState(false)
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState('')
  const parsed=parseRoster(text)
  const check=checkRoster(parsed.rows,students)
  const errors=[...parsed.errors,...check.errors]
  const members=students.filter(s=>!search.trim()||[s.name,schoolSearchText(s.school),s.phone,...s.class_student.map(e=>e.class?.name)].join(' ').includes(search.trim()))
  const selected=students.filter(s=>ids.includes(s.id))
  const membership=(student:StudentWithEnrollments)=>student.class_student.find(e=>e.class_id===group)
  const eligible=members.filter(s=>!membership(s))
  const create=mode==='create'
  const count=create?parsed.rows.length:ids.length
  const invalid=!date||!count||count>100||(create?!!errors.length||!!check.warnings.length&&!confirmed:!group||selected.length!==count)
  const label=classes.find(c=>c.id===group)?.name||'반 미배정'
  async function submit(){
    if(invalid||busy||!review)return
    setBusy(true);setError('')
    try{
      const res=await fetch('/api/students/batch',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(create?
        {mode,rows:parsed.rows,classId:group||null,date,confirmed}:{mode,ids,classId:group,date})})
      const body=await res.json()
      if(!res.ok){setError(body.error||'저장 결과를 확인하세요.');return}
      toast.success('신규 '+body.created+'명 · 반 배정 '+body.assigned+'명'+(body.skipped?' · 기존 배정 유지 '+body.skipped+'명':''))
      await Promise.all(['students','classes','class-students'].map(key=>qc.invalidateQueries({queryKey:[key]})))
      close()
    }catch{setError('저장 결과를 확인할 수 없습니다. 재시도 전 명부를 새로고침하세요.')}
    finally{setBusy(false)}
  }
  return <Dialog open onOpenChange={v=>{if(!v&&!busy)close()}}>
    <DialogContent className="max-h-[94dvh] grid-cols-[minmax(0,1fr)] overflow-y-auto p-4 sm:max-w-2xl sm:p-6 [&_button]:min-h-11">
      <DialogTitle>{review?'저장 전 확인':'여러 학생 관리'}</DialogTitle>
      <DialogDescription>저장해도 초대 링크가 발급되거나 문자가 발송되지 않습니다.</DialogDescription>
      {!review?<><div className="grid grid-cols-2 gap-2">
        {(['create','assign'] as const).map(key=><Button key={key} variant={mode===key?'default':'outline'} aria-pressed={mode===key} onClick={()=>{setMode(key);setError('')}}>{key==='create'?'신규 일괄 등록':'기존 학생 반 배정'}</Button>)}
      </div>
      <div className="grid min-w-0 gap-2 sm:grid-cols-2">
        <label className="grid min-w-0 gap-1 text-sm">배정할 반
          <select className="h-11 w-full min-w-0 rounded-xl border bg-background px-2" value={group} onChange={e=>{setGroup(e.target.value);setIds([])}}>
            <option value="">{create?'나중에 배정':'반 선택'}</option>{classes.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </label>
        {group&&<label className="grid min-w-0 gap-1 text-sm">수강 시작일<Input className="min-h-11 min-w-0" type="date" value={date} onChange={e=>setDate(e.target.value)}/></label>}
      </div>
      {create?<><label className="grid gap-2 text-sm">엑셀에서 아래 순서로 복사해 붙여넣으세요. 최대 100명
        <span className="font-medium">{columns.join(' → ')}</span>
        <Textarea rows={5} className="min-h-28 text-base" aria-label="엑셀 명부 붙여넣기" placeholder="빈 칸은 열을 유지하세요. 학생 이름은 필수입니다." value={text} onChange={e=>{setText(e.target.value);setConfirmed(false)}}/>
      </label>
      {!!errors.length&&<div role="alert" className="max-h-32 overflow-auto text-sm text-destructive">{errors.map((e,i)=><p key={i}>{e}</p>)}</div>}
      {!!check.warnings.length&&<div className="rounded-xl bg-muted p-3 text-sm">
        <div className="max-h-24 overflow-auto">{check.warnings.map(w=><p key={w}>{w}</p>)}</div>
        <label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/>위 학생을 신규로 등록할지 확인했습니다.</label>
      </div>}</>:group&&<>
        <Input aria-label="배정할 학생 검색" className="min-h-11" placeholder="이름, 학교, 연락처, 기존 반 검색" value={search} onChange={e=>setSearch(e.target.value)}/>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" disabled={!eligible.length||new Set([...ids,...eligible.map(s=>s.id)]).size>100} onClick={()=>setIds([...new Set([...ids,...eligible.map(s=>s.id)])])}>검색 결과 선택 · {eligible.length}명</Button>
          <Button variant="ghost" onClick={()=>setIds([])}>선택 해제</Button>
        </div>
        <div className="max-h-[35dvh] divide-y overflow-y-auto text-sm">{members.map(s=>{
          const row=membership(s)
          return <label key={s.id} className="flex min-h-12 items-center gap-3 py-1">
            <input type="checkbox" checked={ids.includes(s.id)} disabled={!!row||ids.length>=100&&!ids.includes(s.id)} onChange={e=>setIds(e.target.checked?[...ids,s.id]:ids.filter(id=>id!==s.id))}/>
            <span>{s.name} · {schoolLabel(s.school)} {s.grade} {s.phone?.slice(-4)}</span>
            {row&&<span className="ml-auto text-xs">{row.left_at?'개별 재등록 필요':'이미 배정됨'}</span>}
          </label>
        })}{!members.length&&<p>검색 결과가 없습니다.</p>}</div>
      </>}
      </>:<>
        <b>{create?'신규 등록':'반 배정'} {count}명 · {label} {group&&date}</b>
        <div className="max-h-[48dvh] divide-y overflow-y-auto">{(create?parsed.rows:selected).map((s,i)=><div className="break-words py-2 text-sm" key={i}>
          <b>{i+1}. {s.name}</b> · {schoolLabel(s.school)} {s.grade} · {s.phone||'번호 없음'}
          {create&&<p className="text-muted-foreground">어머니 {s.mother_phone||'—'} · 아버지 {s.father_phone||'—'}</p>}
        </div>)}</div>
      </>}
      {error&&<p role="alert" className="text-sm text-destructive">{error}</p>}
      <div className="sticky bottom-0 flex flex-wrap justify-end gap-2 bg-background py-2">
        <Button variant="outline" disabled={busy} onClick={()=>{if(review){setError('');setReview(false)}else close()}}>{review?'수정':'취소'}</Button>
        <Button disabled={busy||invalid} onClick={()=>review?submit():setReview(true)}>{busy?'저장 중…':count+'명 '+(review?'저장':'검토')}</Button>
      </div>
    </DialogContent>
  </Dialog>
}
