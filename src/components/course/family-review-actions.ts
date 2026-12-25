'use server'

import { staffClasses } from '@/lib/course-access'
import { createServiceClient } from '@/lib/supabase/service'
import { koreanKakaoMobile } from '@/lib/course-kakao-phone'

export async function pendingFamilies() {
  const staff = await staffClasses()
  if (!staff.teacher || !staff.ownerId) return []
  const db = createServiceClient()
  const {data,error} = await db.from('course_family_review').select(`
    id,relation,phone,
    child:student!student_id!inner(name,teacher_id,mother_phone,father_phone),
    sibling:student!other_id!inner(name,teacher_id,mother_phone,father_phone)
  `).eq('child.teacher_id',staff.ownerId).eq('sibling.teacher_id',staff.ownerId)
  if (error) throw error
  type Person = {name:string; mother_phone:string|null; father_phone:string|null}
  return (data as unknown as {id:string; relation:string; phone:string; child:Person; sibling:Person}[]).map(row=>{
    const key = row.relation==='mother'?'mother_phone':'father_phone'
    return {id:row.id,name:row.child.name,other:row.sibling.name,role:key==='mother_phone'?'어머니':'아버지',
      last:row.phone.slice(-4), canLink:!row.child[key]?.trim() && koreanKakaoMobile(row.sibling[key])===row.phone}
  })
}

export async function reviewFamily(id:string, allow:boolean) {
  const staff = await staffClasses()
  if (!staff.teacher || !staff.ownerId || typeof allow!=='boolean') return false
  const {data,error}=await createServiceClient().rpc('review_qr_family',{p_teacher:staff.ownerId,p_id:id,p_allow:allow})
  if(error) throw error
  return data===true
}
