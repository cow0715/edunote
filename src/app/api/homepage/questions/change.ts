import { NextRequest, NextResponse } from 'next/server'
import { isAskEnabled, isAskRequest, readAskSession } from '../ask-session'

const headers = { 'Cache-Control': 'private, no-store' }
const fail = (error:string, status:number) => NextResponse.json({ error }, { status, headers })

export async function changeQuestion(req:NextRequest, id:string, action:'withdraw'|'delete') {
  if (!isAskRequest(req)) return fail('요청을 확인해 주세요.',403)
  if (!isAskEnabled()) return fail('질문 로그인을 사용할 수 없습니다.',503)
  try {
    const session = await readAskSession(req)
    if (!session) return fail('질문 로그인이 필요합니다.',401)
    if (req.headers.get('x-ask-nonce') !== session.nonce) return fail('다시 로그인해 주세요.',403)
    const {data, error} = await session.db.rpc('homepage_' + action + '_question', {
      p_id: id, p_owner: session.owner,
    })
    if (error) throw error
    if (data !== true) return fail('질문을 찾을 수 없습니다.',404)
    return new NextResponse(null, {status:action==='withdraw'?204:202, headers})
  } catch {
    return fail('요청을 처리하지 못했습니다. 잠시 후 다시 시도해 주세요.',503)
  }
}
