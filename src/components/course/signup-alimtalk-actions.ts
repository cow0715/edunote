'use server'

import { staffClasses } from '@/lib/course-access'
import { createServiceClient } from '@/lib/supabase/service'
import { classSignupDelivery } from '@/lib/course-signup-alimtalk'
import { koreanKakaoMobile } from '@/lib/course-kakao-phone'
import { noticeOwner } from './notice-data'
import { currentSignupKey, signupRecord, signupReceipts, type SignupHistory } from '@/lib/signup-history'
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

// Match the dispatch constraint across classes, including archived classes.
export async function signupHistory():Promise<SignupHistory>{
  const {db,teacher}=await noticeOwner()
  const history:SignupHistory={}
  const size=500
  for(let offset=0; ; offset+=size){
    const {data,error}=await db.from('course_notice_hold')
      .select('student_id,event_key,detail,created_at,student!inner(phone,mother_phone,father_phone)')
      .eq('student.teacher_id',teacher).eq('kind','invite').like('event_key','signup-v1:%')
      .order('created_at',{ascending:false}).order('id').range(offset,offset+size-1)
    if(error)throw error
    const matches=data.flatMap(row=>{
      const person=Array.isArray(row.student)?row.student[0]:row.student
      const match=person && currentSignupKey(row,person)
      return match?[{row,...match}]:[]
    })
    const receipts=await signupReceipts(matches.map(m=>m.row),teacher)
    for(const {row,key,retryable} of matches){
      // A legacy role-only claim also prevents retrying a newer failed request.
      if(!history[key] || (!history[key].blocked && !retryable))
        history[key]=signupRecord(row.created_at,receipts.get(row)?.status,retryable)
    }
    if(data.length<size)return history
  }
}
