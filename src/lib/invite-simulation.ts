import {directPortalEnabled} from '@/lib/direct-portal'
import {inviteContacts,type Member,type InviteContact} from './notice-center'
import {invitationPlan} from './invite-delivery'
import {presets} from './talk-presets'

export type Scenario='success'|'failure'
export function simulateInvites(selected:InviteContact[],students:Member[],scenario:Scenario,copy:{student?:string;parent?:string}={}){
  const eligible=[...inviteContacts(students,'student'),...inviteContacts(students,'parent')]
  return selected.map(({id,role,name,label})=>{
    const current=eligible.find(r=>r.id===id&&r.role===role)
    const student=students.find(s=>s.id===id)
    const recipient=name+' · '+label
    if(!current){
      const missing=student&&(role==='student'?student.status==='번호 없음':!student.guardians.some(g=>g.role===role))
      return {recipient,ok:false,detail:missing?'명부 번호 누락 또는 오류':'수강·가입 상태 변경'}
    }
    const parent=role!=='student'
    const template=parent?'guardian':'invite'
    const path=directPortalEnabled?'login':parent?'join?role=parent&share=mock&guardian='+role:'join?invite=mock'
    const plan=invitationPlan(parent,(parent?copy.parent:copy.student)||presets[template].body,current.name,path,'https://example.invalid')
    // Local fixture only. Never issue a token, queue a message or call a provider.
    const ok=scenario==='success'
    return {recipient,phone:current.phone,template,plan,ok,detail:ok?'가입 알림톡 전달 성공':'알림톡 전달 실패 · 명부 번호 확인 후 개별 안내 · 문자 미발송'}
  })
}
