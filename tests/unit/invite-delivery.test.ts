import {it,expect} from 'vitest'
import {invitationPlan} from '@/lib/invite-delivery'
it.each([[true,'share/example?guardian=mother','보호자 인증하기'],[false,'api/auth/course/login?invite=example','내 수업 가입하기']] as const)('uses the same destination for talk and fallback %s',(parent,path,label)=>{
  const plan=invitationPlan(parent,'#{학생명} 학생 초대','김학생',path,'https://example.org')
  expect(plan.kakaoOptions.disableSms).toBe(false)
  expect(plan.kakaoOptions.variables['#{이동경로}']).toBe(path)
  expect(plan.text).toBe('김학생 학생 초대\n'+label+' https://example.org/'+path)
  expect(plan.type).toBe('ATA')
})
