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

it('separates channel policy from the roster and scheduled examples',()=>{
  const base=defaults()
  const group={id:'c',name:'수업'}
  const student={id:'s',classIds:['c'],name:'학생',status:'미가입',phone:'미등록',guardians:[]}
  const run=(dispatch?:import('@/lib/notice-dashboard').DispatchMap,override=base)=>noticePlan([group],[student],base,{c:override},new Date(),dispatch)
  const paused=run({homework:{paused:true},vocab:{paused:false,configured:false}})
  expect(paused.conditional.filter(r=>['homework','check','again'].includes(r.kind)).map(r=>r.actual)).toEqual(Array(3).fill('학생만 · 중지됨'))
  expect(paused.active).toBe(1)
  expect(paused.scheduled[0].status).toBe('번호 없음')
  expect(paused.conditional.filter(r=>r.actual.includes('예약 작업 확인 필요'))).toHaveLength(4)
  expect(paused.conditional.find(r=>r.kind==='answer')?.actual).toBe('학생만 · 설정 확인 필요')
  expect(run({answer:{paused:true}}).conditional.find(r=>r.kind==='answer')?.actual).toBe('학생만 · 중지됨')
  const other=defaults()
  other.rules.vocab.student=false
  other.rules.vocab.parent=true
  const reverse=run({homework:{paused:false},vocab:{paused:true,unavailable:'검수 필요'}},other)
  expect(reverse.channels.map(r=>r.status)).toEqual(['사용 중 · 발생 시 자격 확인','중지됨 · 검수 필요','설정 확인 필요'])
  expect(reverse.conditional.find(r=>r.kind==='vocab')).toMatchObject({audience:'학부모',actual:'학생만 · 중지됨 · 검수 필요'})
  other.rules.vocab.parent=false
  expect(run({},other).channels.every(r=>r.status==='설정 확인 필요')).toBe(true)
  expect(run().active).toBe(0)
  expect(run({homework:{paused:false,unavailable:'승인 필요'}}).channels[0].status).toBe('발송 불가 · 승인 필요')
  expect(noticePlan([],[],base,{},new Date(),{homework:{paused:false},vocab:{paused:false}}).active).toBe(2)
})
