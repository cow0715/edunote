import 'server-only'
import {requestOrigin,siteFor,siteOrigin} from '@/lib/portal-urls'
import { askPrivacy } from './privacy'
import { createHash, randomBytes } from 'node:crypto'
import { cookies } from 'next/headers'
import type { NextRequest } from 'next/server'
import { createServiceClient } from '@/lib/supabase/service'

export const askCookie = 'edunote_ask'
const lifetime = 24 * 60 * 60
const digest = (value: string) => createHash('sha256').update(value).digest('hex')
const validToken = (value?: string): value is string => !!value && /^[A-Za-z0-9_-]{43}$/.test(value)

export function isAskEnabled() {
  if (process.env.NODE_ENV === 'production') {
    const {contact, url} = askPrivacy()
    if (!contact || !url) return false
  }
  const domain=process.env.EDUNOTE_DOMAIN
  const canonical=domain&&siteFor('https://'+domain)==='homepage'
  return process.env.HOMEPAGE_ASK_ENABLED === 'true' &&
    !!process.env.COURSE_KAKAO_REST_KEY && Boolean(canonical || process.env.COURSE_KAKAO_REDIRECT_URI || process.env.HOMEPAGE_ASK_REDIRECT_URI || process.env.NODE_ENV === 'production') &&
    !!process.env.NEXT_PUBLIC_SUPABASE_URL && !!process.env.SUPABASE_SERVICE_ROLE_KEY
}

export function canSubmitQuestions() {
  return isAskEnabled() && process.env.HOMEPAGE_ASK_SUBMISSIONS_ENABLED === 'true'
}

// Call only after Share has verified the app and Kakao account from a trusted event.
// This procedure also runs during a shutdown. It never touches course sessions or records.
export async function unlinkAskAccount(kakaoId: string) {
  if (!/^[1-9]\d{0,18}$/.test(kakaoId)) throw new Error('유효한 계정이 필요합니다.')
  const { error } = await createServiceClient().rpc('homepage_unlink_ask', {
    p_owner: digest('homepage-question:' + kakaoId),
  })
  if (error) throw new Error('질문 계정 연결 해제를 완료하지 못했습니다.')
}

const writeNonce = (token: string) => digest('homepage-ask-write:' + token)

// A paused board reveals neither identity nor rows. Even an expired cookie can be cleared.
export function logoutNonce(req: NextRequest) {
  const token = req.cookies.get(askCookie)?.value
  return validToken(token) ? writeNonce(token) : undefined
}

// Only the verified Kakao callback for intent=ask can issue this cookie.
// Preserve the existing owner key without granting a course session or storing the Kakao ID.
export async function issueAskSession(kakaoId: string) {
  if (!isAskEnabled() || !/^[1-9]\d{0,18}$/.test(kakaoId)) throw new Error('질문 로그인을 확인해 주세요.')
  const jar = await cookies()
  const previous = jar.get(askCookie)?.value
  const db = createServiceClient()
  const expired = await db.from('homepage_ask_session').delete().lte('expires_at', new Date().toISOString())
  if (expired.error) throw expired.error
  if (validToken(previous)) {
    const revoked = await db.from('homepage_ask_session').delete().eq('token_hash', digest(previous))
    if (revoked.error) throw revoked.error
  }

  const token = randomBytes(32).toString('base64url')
  const { error } = await db.from('homepage_ask_session').insert({
    token_hash: digest(token), owner_key: digest('homepage-question:' + kakaoId),
  })
  if (error) throw error
  jar.set(askCookie, token, {
    httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax', path: '/', maxAge: lifetime,
  })
}

// Logout remains available during a pause. Other handlers must first check isAskEnabled().
export async function readAskSession(req: NextRequest) {
  const token = req.cookies.get(askCookie)?.value
  if (!validToken(token)) return null
  const db = createServiceClient()
  const tokenHash = digest(token)
  const { data, error } = await db.from('homepage_ask_session')
    .select('owner_key').eq('token_hash', tokenHash).gt('expires_at', new Date().toISOString()).maybeSingle()
  if (error) throw error
  if (!data || typeof data.owner_key !== 'string' || !/^[a-f0-9]{64}$/.test(data.owner_key)) return null
  // A stale tab must never submit work under a new cookie. Keep the token and its DB hash server-side.
  return { db, owner: data.owner_key, tokenHash, nonce: writeNonce(token) }
}

export function isAskRequest(req: NextRequest) {
  const origin = requestOrigin(req)
  const expected = siteFor(origin) === 'admin' ? siteOrigin('homepage', origin) : origin
  return req.headers.get('origin') === expected && req.headers.get('x-homepage') === 'ask'
}
