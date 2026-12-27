import 'server-only'
import { cookies } from 'next/headers'
import { createServiceClient } from '@/lib/supabase/service'
import { hashToken } from '@/lib/course-access'

export const classSignupCookie = 'course_class_signup'
export const classSignupToken = /^[A-Za-z0-9_-]{32}$/
export const classSignupPath = '/join/class'

export async function classSignupInfo(token: string) {
  if (!classSignupToken.test(token)) return null
  const db = createServiceClient()
  const { data, error } = await db.from('course_class_qr')
    .select('token,class_id,expires_at, class!inner(name, learning_mode, archived_at), week(start_date)')
    .eq('token', token).gt('expires_at', new Date().toISOString())
    .eq('class.learning_mode', 'csat').is('class.archived_at', null).maybeSingle()
  if (error) throw error
  const group = data?.class as unknown as { name: string } | undefined
  const week = data?.week as unknown as { start_date: string } | undefined
  return group ? { name: group.name, date: week?.start_date, classId:data!.class_id, fixed:data!.expires_at==='infinity' } : null
}

export async function classSignupDraft() {
  const token = (await cookies()).get(classSignupCookie)?.value ?? ''
  if (!classSignupToken.test(token)) return null
  const { data, error } = await createServiceClient().from('course_class_qr_draft')
    .select('qr_token, name, school, mother_phone, father_phone, guardian_phone, relation').eq('token_hash', hashToken(token))
    .gt('expires_at', new Date().toISOString()).maybeSingle()
  if (error) throw error
  return data ? { ...data, token } : null
}

export async function removeExpiredClassSignup() {
  const db = createServiceClient()
  const now = new Date().toISOString()
  const codes = await db.from('course_class_qr').delete().lte('expires_at', now)
  const drafts = await db.from('course_class_qr_draft').delete().lte('expires_at', now)
  if (drafts.error || codes.error) throw Error('만료된 가입 정보를 정리하지 못했어요.')
}
