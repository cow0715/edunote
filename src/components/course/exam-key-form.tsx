'use client'
import { Input as FieldInput } from '@/components/ui/input'
import { NativeSelect } from '@/components/ui/native-select'

import { useMemo, useState } from 'react'
import { useSettingsEditState } from '@/components/grade/settings-edit-state'
import { ActionForm } from './action-form'
import { classifyCourseItem, type CourseTag } from '@/lib/course-taxonomy'
import { getDefaultMockExamPoints, getDefaultMockExamQuestionType, MOCK_EXAM_TYPE_OPTIONS } from '@/lib/mock-exam'

type ExamFormProps = {classId: string; weekId: string; tags: CourseTag[]}

export const examControl = 'w-full min-w-0 min-h-11! rounded-xl! border bg-background px-2! text-base sm:text-sm'

export function typeOptions(tags: CourseTag[]) {
  const groups = new Map<string, CourseTag[]>()
  const names = new Map<string, number>()
  for (const tag of tags) {
    const group = groups.get(tag.categoryId) ?? []
    group.push(tag)
    groups.set(tag.categoryId,group)
    names.set(tag.name,(names.get(tag.name) ?? 0) + 1)
  }
  return Array.from(groups, ([id,group]) =>
    <optgroup key={id} label={group[0].categoryName}>
      {group.map(t=><option key={t.id} value={t.id}>
        {names.get(t.name)===1 ? t.name : t.categoryName+' · '+t.name}
      </option>)}
    </optgroup>)
}

export function ExamKeyForm({classId,weekId,tags}: ExamFormProps) {
  const [size,setSize] = useState(12)
  const [draft,setDraft] = useState<Record<string,string>>({})
  const [saving,setSaving] = useState(false)
  const dirty = Object.keys(draft).length>0
  useSettingsEditState('exam-key',dirty,saving)
  const options = useMemo(()=>typeOptions(tags),[tags])
  const defaults = useMemo(()=>Array.from({length:size},(_,index)=>{
    if (size !== 45) return ''
    const type = getDefaultMockExamQuestionType(index+1)
    return tags.length ? classifyCourseItem({type},tags,index+1).tagId ?? '' : type
  }),[size,tags])
  // Keep edits after validation errors and when switching between half and full papers.
  function bind(name: string, fallback='') {
    const key = name==='title' ? name : size+'-'+name
    return {
      name, value:draft[key] ?? fallback,
      onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
        const value = event.target.value
        setDraft(prev=>{
          const next={...prev}
          if (value===fallback) delete next[key]
          else next[key]=value
          return next
        })
      },
    }
  }
  const total = defaults.reduce((sum,_,i)=>sum+Number(draft[size+'-points'+i] ?? (size===45 ? getDefaultMockExamPoints(i+1) : 2)),0)
  const invalidTotal = size===45 && total!==100
  const otherSize = size===45 ? 12 : 45
  const hasOtherDraft = Object.keys(draft).some(key=>key.startsWith(otherSize+'-'))
  return <details className="@container min-w-0">
    <summary className="min-h-11 cursor-pointer content-center font-bold">정답표 직접 입력{saving?' · 등록 중':dirty?' · 미저장':''}</summary>
    <ActionForm fields={{op:'exam',classId,weekId,size:String(size)}} label="정답표 확정 및 등록" disabled={invalidTotal}
      onPendingChange={setSaving}
      onSaved={()=>setDraft(prev=>Object.fromEntries(Object.entries(prev).filter(([key])=>key.startsWith(otherSize+'-'))))}>
      <div className="grid min-w-0 gap-2 @md:grid-cols-[1fr_10rem]">
        <label className="grid min-w-0 gap-1 font-medium">시험 이름
          <FieldInput {...bind('title')} className={examControl} required maxLength={120} placeholder="주간 하프 A형 1회"/>
        </label>
        <label className="grid min-w-0 gap-1 font-medium">형식
          <NativeSelect className={examControl} value={size} onChange={e=>setSize(Number(e.target.value))}>
            <option value={12}>하프 · 12문항</option><option value={45}>풀 · 45문항</option>
          </NativeSelect>
        </label>
      </div>
      {hasOtherDraft&&<p className="text-sm text-muted-foreground">{otherSize}문항 형식에도 작성 중인 답안이 있어요.</p>}
      <p className="text-sm text-muted-foreground">{size===45?'자동으로 채운 유형과 배점을 확인해 주세요. ':''}응시를 열면 정답과 배점은 고정돼요.</p>
      <div className="grid min-w-0 grid-cols-[1.75rem_minmax(0,1fr)_minmax(0,1fr)] items-center gap-1.5 @xs:grid-cols-[2rem_4.25rem_4.25rem_minmax(0,1fr)]">
        <div className="hidden @xs:contents text-center text-xs font-semibold text-muted-foreground" aria-hidden>
          {['번호','정답','배점','유형'].map(label=><span key={label}>{label}</span>)}
        </div>
        {defaults.map((type,i)=><div key={i} className="contents">
          <b className="row-span-2 text-center tabular-nums @xs:row-span-1">{i+1}</b>
          <NativeSelect required {...bind('answer'+i)} className={examControl} aria-label={(i+1)+'번 정답'}>
            <option value="">정답</option>{[1,2,3,4,5].map(n=><option key={n}>{n}</option>)}
          </NativeSelect>
          <NativeSelect {...bind('points'+i,String(size===45?getDefaultMockExamPoints(i+1):2))} className={examControl} aria-label={(i+1)+'번 배점'}>
            <option value="2">2점</option><option value="3">3점</option>
          </NativeSelect>
          <div className="col-span-2 mb-2 min-w-0 @xs:col-span-1 @xs:mb-0">
            {tags.length
              ? <NativeSelect required {...bind('tagId'+i,type)} className={examControl} aria-label={(i+1)+'번 유형'}>
                  <option value="">유형 선택</option>{options}
                </NativeSelect>
              : <FieldInput required {...bind('type'+i,type)} className={examControl} aria-label={(i+1)+'번 유형'} list="course-types" placeholder="유형 입력" maxLength={40}/>}
          </div>
        </div>)}
      </div>
      <p role="status" className="text-sm tabular-nums">정답 {defaults.filter((_,i)=>draft[size+'-answer'+i]).length}/{size}문항 · 총 {total}점{invalidTotal&&' · 배점 합계를 100점으로 맞춰 주세요.'}</p>
      {!tags.length && <datalist id="course-types">{MOCK_EXAM_TYPE_OPTIONS.map(t=><option key={t}>{t}</option>)}</datalist>}
    </ActionForm>
  </details>
}

export function MissingExamTypes({classId,weekId,tags,exam,missing}: ExamFormProps & {
  exam: string
  missing: {index:number; type:string}[]
}) {
  const [picked,setPicked] = useState<Record<number,string>>({})
  const options = useMemo(()=>typeOptions(tags),[tags])
  const [saving,setSaving] = useState(false)
  const dirty = missing.some(({index})=>Boolean(picked[index]))
  useSettingsEditState('exam-types-'+exam,dirty,saving)
  return <details className="min-w-0 rounded-xl bg-muted px-3">
    <summary className="min-h-11 cursor-pointer content-center text-sm font-semibold">유형 확인 · {missing.length}문항{saving?' · 저장 중':dirty?' · 미저장':''}</summary>
    <p className="text-sm text-muted-foreground">자동으로 찾지 못한 유형을 선택해 주세요. 원래 정답과 성적은 유지돼요.</p>
    <ActionForm fields={{op:'examTypes',classId,weekId,exam}} label="선택한 유형 연결"
      disabled={!dirty} onPendingChange={setSaving} onSaved={()=>setPicked({})}>
      {missing.map(({index,type})=><label key={index} className="grid min-w-0 items-center gap-1 sm:grid-cols-2">
        <span className="break-words text-sm">{index+1}번 · {type}</span>
        <NativeSelect name={'tagId'+index} aria-label={(index+1)+'번 연결할 유형'} className={examControl}
          value={picked[index] ?? ''} onChange={e=>setPicked({...picked,[index]:e.target.value})}>
          <option value="">유형 선택</option>{options}
        </NativeSelect>
      </label>)}
    </ActionForm>
  </details>
}
