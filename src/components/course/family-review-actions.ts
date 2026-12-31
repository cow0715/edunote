'use server'

import { staffClasses } from '@/lib/course-access'
import { createServiceClient } from '@/lib/supabase/service'
import { mayLinkFamily } from '@/lib/services/course-identity'

export async function pendingFamilies() {
  const staff = await staffClasses()
  if (!staff.teacher || !staff.ownerId) return []
  return familyReviews(staff.ownerId)
}

async function familyReviews(owner:string, id?:string) {
  const query = createServiceClient().from('course_family_review').select(`
    id,relation,phone,
    child:student!student_id!inner(name,teacher_id,phone,mother_phone,father_phone),
    sibling:student!other_id!inner(name,teacher_id,mother_phone,father_phone)
  `).eq('child.teacher_id',owner).eq('sibling.teacher_id',owner)
  const {data,error} = await (id === undefined ? query : query.eq('id',id))
  if (error) throw error
  type Person = {name:string; phone?:string|null; mother_phone:string|null; father_phone:string|null}
  return (data as unknown as {id:string; relation:string; phone:string; child:Person; sibling:Person}[]).map(row=>{
    const key = row.relation==='mother'?'mother_phone':'father_phone'
    return {id:row.id,name:row.child.name,other:row.sibling.name,role:key==='mother_phone'?'어머니':'아버지',
      last:row.phone.slice(-4), canLink:mayLinkFamily(row.relation,row.phone,row.child,row.sibling)}
  })
}

export async function reviewFamily(id:string, allow:boolean) {
  const staff = await staffClasses()
  if (!staff.teacher || !staff.ownerId || typeof allow!=='boolean') return false
  if (allow && !(await familyReviews(staff.ownerId,id))[0]?.canLink) return false
  const {data,error}=await createServiceClient().rpc('review_qr_family',{p_teacher:staff.ownerId,p_id:id,p_allow:allow})
  if(error) throw error
  return data===true
}
