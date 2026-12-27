'use server'

import { studentAccount } from '@/lib/course-access'
import { createServiceClient } from '@/lib/supabase/service'
import { withTeacherTransaction } from '@/lib/db/transaction'
import { SaveError } from '@/lib/db/errors'
import { studentClinic } from '@/lib/services/clinic-enrollments'

export async function myClinic(change?: {version:string; ids:string[]}) {
  try {
    const id = await studentAccount()
    if (!id) throw new SaveError('학생 계정으로 다시 로그인해 주세요.',401)
    const db = createServiceClient()
    const student = await db.from('student').select('teacher_id').eq('id',id).single()
    if (student.error) throw student.error
    const owner = await db.from('teacher').select('auth_id').eq('id',student.data.teacher_id)
      .eq('approval_status','approved').single()
    if (owner.error || !owner.data.auth_id) throw new Error()
    const data = await withTeacherTransaction(owner.data.auth_id, context=>studentClinic(context,id,change))
    return { data }
  } catch (error) {
    return { error:error instanceof SaveError ? error.message : '클리닉 정보를 확인하지 못했어요. 다시 시도해 주세요.' }
  }
}
