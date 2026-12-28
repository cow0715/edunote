'use server'

import { staffClasses, hashToken } from '@/lib/course-access'
import { createServiceClient } from '@/lib/supabase/service'
import { classSignupDelivery } from '@/lib/course-signup-alimtalk'
import { koreanKakaoMobile } from '@/lib/course-kakao-phone'
import { signupReceipts } from '@/lib/signup-history'
import { validSelection } from '@/lib/signup-dispatch'
import type { InviteRole } from '@/lib/notice-center'

async function delivery(classId: string, student: string, roles: InviteRole[], preview: boolean, expectedPhone?:string) {
  if (!validSelection(roles)) return null
  const staff = await staffClasses()
  if ((!staff.teacher && classId === 'all') || (staff.teacher && staff.ownerId !== process.env.COURSE_REVIEW_TEACHER_ID)) return null
  if (!staff.teacher && roles.some(role => role !== 'student')) return null
  const classes = staff.classes.map(row => row.id).filter(id => classId === 'all' || classId === id)
  if (!classes.length) return null
  const { data, error } = await createServiceClient().from('class_student').select('class_id')
    .eq('student_id', student).is('left_at', null).lte('joined_at', new Date().toISOString())
    .in('class_id', classes)
    .order('joined_at', { ascending: false }).limit(1).maybeSingle()
  if (error) throw error
  return data ? classSignupDelivery(student, data.class_id, roles, { preview, retryFailed: !preview, ...(expectedPhone ? {expectedPhone} : {}) }) : null
}

export async function courseSignupReadiness(classId: string, student: string, roles: InviteRole[]) {
  return delivery(classId, student, roles, true)
}

export async function sendCourseSignup(classId: string, student: string, roles: InviteRole[]) {
  return delivery(classId, student, roles, false)
}

export async function sendSelectedGuardian(classId:string,student:string,role:'mother'|'father',phone:string){
  if((role!=='mother'&&role!=='father')||!phone||koreanKakaoMobile(phone)!==phone)return '대상 확인 필요'
  const result=await delivery(classId,student,[role],false,phone)
  if(!result)return '발송 불가 · 권한 또는 수강 상태 확인'
  if(!result.ready)return '제외 · 가입 상태, 번호 또는 승인 설정 확인'
  return result.note
}

export async function guardianHistory(classId:string){
  const staff=await staffClasses()
  if(!staff.teacher||staff.ownerId!==process.env.COURSE_REVIEW_TEACHER_ID)return {}
  const classes=staff.classes.map(c=>c.id).filter(id=>classId==='all'||classId===id)
  if(!classes.length)return {}
  const {data,error}=await createServiceClient().from('course_notice_hold')
    .select('student_id,event_key,detail,created_at,student(mother_phone,father_phone)')
    .eq('kind','invite').in('class_id',classes).order('created_at',{ascending:false})
  if(error)throw error
  const receipts=await signupReceipts(data.filter(r=>/^signup-v1:(mother|father)(:|$)/.test(r.event_key)),staff.ownerId)
  const history:Record<string,string>={}
  for(const row of data){
    const student=Array.isArray(row.student)?row.student[0]:row.student
    if(!student)continue
    for(const role of ['mother','father'] as const){
      const phone=koreanKakaoMobile(role==='mother'?student.mother_phone:student.father_phone)
      const prefix='signup-v1:'+role
      if(!phone||![prefix,prefix+':'+hashToken(row.student_id+':'+phone).slice(0,16)].includes(row.event_key))continue
      const state=receipts.get(row)?.status
      const label=state==='failed'?'발송 실패':state==='accepted'?'접수 · 결과 대기':state==='delivered'?'수신 완료':'이력 확인 필요'
      history[row.student_id+':'+role]??=new Date(row.created_at).toLocaleDateString('ko-KR',{timeZone:'Asia/Seoul'})+' '+label
    }
  }
  return history
}
