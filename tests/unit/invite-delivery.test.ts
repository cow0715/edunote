import {it,expect} from 'vitest'
import {invitationRecipient,invitationPlan} from '@/lib/invite-delivery'
it.each([[true,'api/auth/course/login?role=parent&share=example&guardian=mother','보호자 계정 연결'],[false,'api/auth/course/login?invite=example','내 수업 연결하기']] as const)('uses only Alimtalk %s',(parent,path,label)=>{
  const plan=invitationPlan(parent,'#{학생명} 학생 초대','김학생',path,'https://example.org')
  expect(plan.kakaoOptions).toEqual({disableSms:true,variables:{'#{학생명}':'김학생','#{이동경로}':path}})
  expect(plan.text).toBe('김학생 학생 초대\n'+label+' https://example.org/'+path)
  expect(plan.channel).toBe('kakao')
})

it.each(['student','mother','father'] as const)('uses the current %s roster only',role=>{
  const row={phone:'01011111111',mother_phone:'01022222222',father_phone:'01033333333',kakao_phone:'01099999999'}
  const key=role==='student'?'phone':role==='mother'?'mother_phone':'father_phone'
  expect(invitationRecipient(row,role).phone).toBe(row[key])
  expect(invitationRecipient({...row,[key]:'+82 10-4444-4444'},role).phone).toBe('01044444444')
  for(const bad of [null,'','bad'])expect(invitationRecipient({...row,[key]:bad},role)).toMatchObject({phone:null,error:expect.stringContaining('실패')})
})
