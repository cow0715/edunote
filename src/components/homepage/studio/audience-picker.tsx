import { ActionControl, AlertMessage, ChoiceInput } from '@/components/ui/interaction'
import { useId } from 'react'
import type { Audience, ClassOption } from './audience'

type Props = {
  value: Audience
  classes: ClassOption[]
  error?: string
  listed?: boolean
  onChange: (value: Audience, listed?:boolean) => void
}

export function AudiencePicker({ value, classes, error, onChange, listed=false }: Props) {
  const group = useId()
  const inCourse = value.course !== 'off'
  const available = new Set(classes.map(c => c.id))
  const selected = value.classIds.filter(id => available.has(id))
  const missing = value.classIds.length - selected.length

  return <fieldset className="hm-audience">
    <legend>홈페이지 공개 설정</legend>
    <div className="hm-options hm-listing">
      {([
        ['web','전체 공개','로그인 없이 본문과 첨부파일을 볼 수 있어요.'],
        ['locked','수강생 전용','홈페이지에는 제목과 자물쇠만 표시해요.'],
        ['hidden','홈페이지 비노출','홈페이지에 제목도 표시하지 않아요.'],
      ] as const).map(([mode,name,description])=>
        <label key={mode}>
          <ChoiceInput type="radio" name={group+'-listing'} aria-label={name}
            checked={value.web?mode==='web':listed?mode==='locked':mode==='hidden'}
            onChange={()=>onChange({...value, web:mode==='web',
              ...(!inCourse&&mode!=='web'?{course:'all' as const,parents:true,classIds:[]}:{}),
            },mode==='locked')}/>
          <span><strong>{name}</strong><small>{description}</small></span>
        </label>)}
    </div>
    {value.web&&<>
      <p role="status" className="hm-public-warning">누구나 글과 첨부파일을 볼 수 있습니다.</p>
      <label><ChoiceInput type="checkbox" checked={inCourse} onChange={e=>onChange({
        web:true,course:e.target.checked?'all':'off',classIds:[],parents:e.target.checked,
      })}/>내 수업에도 게시</label>
    </>}
    {inCourse && <fieldset>
      <legend>내 수업 열람 대상</legend>
      <div className="hm-options">
        <label>
          <ChoiceInput type="radio" name={group} checked={value.course === 'all'}
            onChange={() => onChange({ ...value, course: 'all', classIds: [] })} />
          전체 재원생
        </label>
        <label>
          <ChoiceInput type="radio" name={group} checked={value.course === 'classes'}
            onChange={() => onChange({ ...value, course: 'classes', classIds: [] })} />
          특정 반
        </label>
      </div>
      {value.course === 'classes' && (error ? <AlertMessage>{error}</AlertMessage> : <>
        {!!classes.length && <>
          <p role="status">{selected.length ? selected.length + '개 반 선택' : '반을 선택해 주세요.'}</p>
          <div className="hm-class-list" role="group" aria-label="반 선택">
            {classes.map(c => <label key={c.id}>
              <ChoiceInput type="checkbox" checked={value.classIds.includes(c.id)}
                onChange={e => onChange({ ...value, classIds: e.target.checked
                  ? [...value.classIds, c.id] : value.classIds.filter(id => id !== c.id) })} />
              {c.name}
            </label>)}
          </div>
        </>}
        {!classes.length && <p role="status">선택할 수 있는 반이 없습니다.</p>}
        {!!missing && <div className="hm-head">
          <AlertMessage>확인할 수 없는 반 {missing}개</AlertMessage>
          <ActionControl type="button" onClick={() => onChange({ ...value, classIds: selected })}>해당 반 제외</ActionControl>
        </div>}
      </>)}
      <label>
        <ChoiceInput type="checkbox" checked={value.parents} onChange={e => onChange({ ...value, parents: e.target.checked })} />
        학부모도 열람 가능
      </label>
    </fieldset>}
  </fieldset>
}
