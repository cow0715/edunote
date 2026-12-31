import {expect,it} from 'vitest'
import {defaults} from '@/lib/notice-center'
import {copyFor} from '@/lib/talk-review'
import {fieldsFor,noticePlan,preflight,validOrigin} from '@/lib/notice-planning'
import {presets,type TalkKey} from '@/lib/talk-presets'

it('checks all designs and flags event-specific or broken variables',()=>{
  for(const key of Object.keys(presets) as TalkKey[]){
    const p=presets[key]
    expect(preflight(key,{content:p.body,title:p.title,format:p.format,button:p.button,url:'#{이동경로}'},'003001',true,true)).toEqual([])
  }
  expect(fieldsFor('weekly')).toEqual(['학생명','주차'])
  const copy={...copyFor(defaults(),'absent'),content:'#{시험명} #{학생명',button:'보기',url:'http://example.com',format:'image' as const}
  expect(preflight('absent',copy,'demo',false,false)).toHaveLength(5)
  expect(validOrigin('https://school.test')).toBe(true)
  expect(validOrigin('https://localhost')).toBe(false)
  expect(validOrigin('https://school.test/path')).toBe(false)
})
it('uses effective class settings, preserves delayed Sunday reports on Monday and excludes invitations',()=>{
  const cfg=defaults()
  cfg.rules.weekly.time='22:00'
  const other=defaults()
  other.rules.weekly.parent=false
  other.rules.vocab.student=false
  const plan=noticePlan([{id:'a',name:'A'},{id:'b',name:'B'}],[{id:'x',classIds:['a','b'],name:'학생',phone:'미등록',status:'미가입',guardians:[]}],cfg,{b:other},new Date('2026-12-14T07:30:00+09:00'))
  expect(plan.scheduled).toMatchObject([{classId:'a',role:'학부모',time:'2026-12-14 08:00',status:'번호 없음'}])
  expect(plan.conditional.some(r=>r.kind==='invite'||(r.classId==='b'&&r.kind==='vocab'))).toBe(false)
})
