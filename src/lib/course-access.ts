import 'server-only'
import { cookies } from 'next/headers'
import { createHash, randomBytes } from 'node:crypto'
import { cache } from 'react'
import { getAuth, getTeacherId } from '@/lib/api'
import { createServiceClient } from '@/lib/supabase/service'

export const sessionCookie = 'edunote_course'
export const cookieOptions = { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax' as const, path: '/' }
export const courseToken = () => randomBytes(24).toString('base64url')
export const hashToken = (token: string) => createHash('sha256').update(token).digest('hex')

export const courseIdentity = cache(async () => {
  const value = (await cookies()).get(sessionCookie)?.value
  if (!value) return null
  const db = createServiceClient()
  const { data, error } = await db.from('course_session').select('kakao_id').eq('token_hash', hashToken(value)).gt('expires_at', new Date().toISOString()).maybeSingle()
  if (error) throw error
  return data?.kakao_id as string | undefined ?? null
})

export const studentAccount = cache(async () => {
  const account = await courseIdentity()
  if (!account) return null
  const { data, error } = await createServiceClient().from('course_membership').select('student_id').eq('kakao_id', account).not('student_id','is',null).maybeSingle()
  if (error) throw error
  return data?.student_id as string | undefined ?? null
})

export const activeClasses = cache(async (studentId: string) => {
  const { data, error } = await createServiceClient().from('class_student').select('class_id,class!inner(archived_at,learning_mode)').eq('class.learning_mode','csat').eq('student_id',studentId).is('left_at',null).is('class.archived_at',null).lte('joined_at',new Date().toISOString())
  if (error) throw error
  return (data ?? []).map(row => String(row.class_id))
})

export async function staffClasses(assistantOnly = false) {
  const auth = assistantOnly ? null : await getAuth()
  const teacher = auth?.user && await getTeacherId(auth.supabase,auth.user.id)
  const db = createServiceClient()
  let classes = db.from('class').select('id,name').eq('learning_mode','csat').is('archived_at',null).order('name')
  if (teacher) classes = classes.eq('teacher_id',teacher)
  else {
    const account = await courseIdentity()
    if (!account) return { teacher: false, classes: [] }
    const { data, error } = await db.from('course_membership').select('class_id').eq('kakao_id',account).not('class_id','is',null)
    if (error) throw error
    classes = classes.in('id',(data ?? []).map(r => r.class_id))
  }
  const { data, error } = await classes
  if (error) throw error
  return { teacher: !!teacher, classes: data ?? [] }
}
