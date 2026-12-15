import { useId } from 'react'
import type { Audience, ClassOption } from './audience'

type Props = {
  value: Audience
  classes: ClassOption[]
  error?: string
  onChange: (value: Audience) => void
}

export function AudiencePicker({ value, classes, error, onChange }: Props) {
  const group = useId()
  const inCourse = value.course !== 'off'
  const available = new Set(classes.map(c => c.id))
  const selected = value.classIds.filter(id => available.has(id))
  const missing = value.classIds.length - selected.length

  return <fieldset className="hm-audience">
    <legend>게시 위치</legend>
    <div className="hm-options">
      <label>
        <input type="checkbox" checked={inCourse} onChange={e => onChange({
          web: value.web, course: e.target.checked ? 'all' : 'off', classIds: [], parents: false,
        })} />
        내 수업
      </label>
      <label>
        <input type="checkbox" checked={value.web} onChange={e => onChange({ ...value, web: e.target.checked })} />
        홈페이지
      </label>
    </div>
    {value.web ? <p role="status" className="hm-public-warning">누구나 글과 첨부파일을 볼 수 있습니다.</p>
      : !inCourse && <p role="alert">게시 위치를 선택해 주세요.</p>}
    {inCourse && <fieldset>
      <legend>공개 대상</legend>
      <div className="hm-options">
        <label>
          <input type="radio" name={group} checked={value.course === 'all'}
            onChange={() => onChange({ ...value, course: 'all', classIds: [] })} />
          전체 재원생
        </label>
        <label>
          <input type="radio" name={group} checked={value.course === 'classes'}
            onChange={() => onChange({ ...value, course: 'classes', classIds: [] })} />
          특정 반
        </label>
      </div>
      {value.course === 'classes' && (error ? <p role="alert">{error}</p> : <>
        {!!classes.length && <>
          <p role="status">{selected.length ? selected.length + '개 반 선택' : '반을 선택해 주세요.'}</p>
          <div className="hm-class-list" role="group" aria-label="반 선택">
            {classes.map(c => <label key={c.id}>
              <input type="checkbox" checked={value.classIds.includes(c.id)}
                onChange={e => onChange({ ...value, classIds: e.target.checked
                  ? [...value.classIds, c.id] : value.classIds.filter(id => id !== c.id) })} />
              {c.name}
            </label>)}
          </div>
        </>}
        {!classes.length && <p role="status">선택할 수 있는 반이 없습니다.</p>}
        {!!missing && <div className="hm-head">
          <p role="alert">확인할 수 없는 반 {missing}개</p>
          <button type="button" onClick={() => onChange({ ...value, classIds: selected })}>해당 반 제외</button>
        </div>}
      </>)}
      <label>
        <input type="checkbox" checked={value.parents} onChange={e => onChange({ ...value, parents: e.target.checked })} />
        학부모도 열람 가능
      </label>
    </fieldset>}
  </fieldset>
}
