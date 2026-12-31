import type { SupabaseClient } from '@supabase/supabase-js'
import { koreanKakaoMobile } from '../course-kakao-phone'

export const studentLifetime = 7 * 86400
export const challengeLifetime = 15 * 60

export async function startCourseSession(db: SupabaseClient, session: string, kakao: string,
  invite: { hash: string; phone: string | null } | null) {
  if (!invite) {
    // Ordinary logins must neither read nor clear consent for a pending invitation.
    const { error } = await db.from('course_session').insert({
      token_hash: session, kakao_id: kakao,
      expires_at: new Date(Date.now() + studentLifetime * 1000).toISOString(),
    })
    return { data: null, error }
  }
  return db.rpc('begin_course_signup', {
    p_session: session, p_kakao: kakao, p_phone: invite.phone, p_invite: 'phone:' + invite.hash,
  })
}

export function inviteOutcome(status: string | null, phone: string | null, sms: boolean) {
  if (status === 'linked') return 'linked'
  if (sms && (status === 'mismatch' || (!phone && status === 'phone_required'))) return 'challenge'
  return status === 'mismatch' ? 'mismatch' : 'invalid'
}

type Challenge = { p_token: string; p_session: string | null }
type Contact =
  | { p_op: 'start'; p_relation: 'student'; p_token: string; p_session: string; p_invite: string }
  | { p_op: 'start'; p_relation: 'mother' | 'father' | 'parent'; p_token: string; p_student: string;
      p_kakao: string; p_phone: string | null; p_share: string; p_guardian: string }
  | (Challenge & ({ p_op: 'info' } | { p_op: 'send'; p_code: string } |
      { p_op: 'verify'; p_code: string; p_guardian: string }))

export async function contactTransition(db: SupabaseClient, input: Contact) {
  // Only the verified session may start a student challenge. Parents must present
  // the share capability and cannot supply a student invitation or session.
  if (input.p_op === 'start') {
    if (input.p_relation === 'student') {
      if (!input.p_session || !input.p_invite.startsWith('phone:')) return { data: { status: 'invalid' }, error: null }
    } else if (!input.p_guardian || !input.p_student || !input.p_share || !input.p_kakao ||
        (input.p_phone !== null && koreanKakaoMobile(input.p_phone) !== input.p_phone)) {
      return { data: { status: 'invalid' }, error: null }
    }
  }
  if ('p_code' in input && input.p_code.length !== 64) return { data: { status: 'invalid' }, error: null }
  return db.rpc('course_contact_step', input)
}

export function portalDecision(role: 'student' | 'parent', qr: boolean, linking: boolean, status: string) {
  if (status === 'linked') return 'linked'
  if (role === 'student' && qr && status === 'mismatch') return 'qr-mismatch'
  if (status === 'consent' && !linking) return role === 'student' && qr ? 'qr-connect' : 'connect'
  return 'mismatch'
}

type Person = { mother_phone: string | null; father_phone: string | null; phone?: string | null }
export function mayLinkFamily(relation: string, phone: string, child: Person, sibling: Person) {
  if (relation !== 'mother' && relation !== 'father') return false
  const key = relation === 'mother' ? 'mother_phone' : 'father_phone'
  return !child[key]?.trim() && koreanKakaoMobile(sibling[key]) === phone &&
    ![child.phone, child.mother_phone, child.father_phone].some(number => koreanKakaoMobile(number) === phone)
}

// Returning students never use the family fields entered in a new QR draft.
export function signupOutcome(status: string | undefined) {
  switch (status) {
    case 'linked': return 'enrolled'
    case 'existing': return 'attendance'
    case 'guardian': case 'guardian_mismatch': case 'mismatch': return status
    default: return 'retry'
  }
}
