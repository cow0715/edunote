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
    .select('*, class!inner(name, learning_mode, archived_at)')
    .eq('token', token).gt('expires_at', new Date().toISOString())
    .eq('class.learning_mode', 'csat').is('class.archived_at', null).maybeSingle()
  if (error) throw error
  const group = data?.class as unknown as { name: string } | undefined
  if (!group || !data) return null
  const info = { name: group.name, classId: String(data.class_id) }
  if (typeof data.registration_open !== 'boolean') {
    return { ...info, date: null, message: '서버 업데이트 중이에요. 신규 가입은 잠시 후 다시 시도해 주세요.' }
  }
  if (!data.registration_open) return { ...info, date: null, message: '신규 가입이 닫혀 있어요.' }
  const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Seoul' }).format(new Date())
  const lesson = await db.from('week').select('start_date').eq('class_id', info.classId)
    .gte('start_date', today).order('start_date').limit(1).maybeSingle()
  if (lesson.error) throw lesson.error
  const date = lesson.data?.start_date ?? null
  return { ...info, date, message: date ? '' : '예정된 수업이 없어 가입할 수 없어요. 선생님께 일정을 확인해 주세요.' }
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
