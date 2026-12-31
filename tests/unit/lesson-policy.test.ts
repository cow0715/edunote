import {describe,it,expect} from 'vitest'
import {pendingRetry,reminderDeadline,templateFields} from '@/lib/lesson-policy'
import {presets} from '@/lib/talk-presets'
import {operational} from '@/lib/operational-talk'
import {defaults,validConfig} from '@/lib/notice-center'
import {additional} from '@/lib/talk-application'
import {copyFor} from '@/lib/talk-review'
import {inspectionIssues} from '@/lib/talk-inspection'
import {preflight} from '@/lib/notice-planning'

describe('수업 알림 정책',()=>{
 it('기존 등원 안내를 제외한 알림톡 본문을 다로 마무리한다',()=>{
   for(const {body} of [...Object.values(presets),operational.answer,operational.correction]){
     expect(body).not.toMatch(/요[.!?]/)
     expect(body).toMatch(/다\.$/)
   }
 })
 it('기본 설정은 모의고사 발송을 제외하고 새 알림의 검수 조건을 갖춘다',()=>{
   const config=defaults()
   expect(validConfig(config)).toBe(true)
   expect(config.rules.mock).toMatchObject({student:false,parent:false})
   for(const key of additional){
     const copy=copyFor(config,key)
     expect(inspectionIssues(key,copy)).toEqual([])
     expect(preflight(key,copy,'123456',key==='weekly',true)).toEqual([])
   }
 })
 it('추천 형식과 자료 및 보강 등록 문구를 유지한다',()=>{
   const rules=defaults().rules
   for(const key of ['absent','overdue','homework','again','makeup'] as const)expect(rules[key].format).toBe('title')
   expect(rules.vocab.format).toBe('list')
   expect(rules.material.format).toBe('plain')
   expect(rules.weekly.format).toBe('image')
   for(const key of ['material','makeup'] as const)expect(rules[key].text).toMatch(/등록되었습니다\.$/)
   expect(preflight('weekly',copyFor(defaults(),'weekly'),'123456',false,true)).not.toEqual([])
 })
 it('한국 시간 마감 전날 18시에만 알리고 주차별 마감을 우선한다',()=>{
   const now=new Date('2026-12-31T09:00Z')
   expect(reminderDeadline('2026-12-29',{},undefined,now)).toBe('2027-01-01T21:00')
   expect(reminderDeadline('2026-12-29',{},'2027-01-02T20:00',now)).toBeUndefined()
   expect(reminderDeadline('2026-12-29',{},undefined,new Date('2026-12-31T08:59Z'))).toBeUndefined()
 })
 it('미응시 여부를 최신 기록으로 판단한다',()=>{
   const marks=[{id:'a',missed:true}]
   expect(pendingRetry([],marks)).toBe(true)
   for(const verdict of ['review','correct',undefined] as const)
     expect(pendingRetry([[{id:'a',word:'one',meaning:'하나',verdict}]],marks)).toBe(false)
 })
 it('승인 문구의 변수가 없으면 발송에 사용할 수 없다',()=>{
   expect(templateFields('#{학생명}',{})).toBeUndefined()
   expect(templateFields('#{주차}주차',{주차:'3',학생명:'가상'})).toEqual({'#{주차}':'3'})
 })
})
