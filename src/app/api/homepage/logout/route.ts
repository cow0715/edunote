import { NextRequest, NextResponse } from 'next/server'
import { askCookie, isAskRequest, readAskSession } from '../ask-session'

const headers = { 'Cache-Control': 'private, no-store' }

export async function POST(req: NextRequest) {
  const forbidden = () => NextResponse.json({ error: '요청을 확인해 주세요.' }, { status: 403, headers })
  if (!isAskRequest(req)) return forbidden()
  try {
    const session = await readAskSession(req)
    if (session) {
      if (req.headers.get('x-ask-nonce') !== session.nonce) return forbidden()
      const { error } = await session.db.from('homepage_ask_session').delete().eq('token_hash', session.tokenHash)
      if (error) throw error
    }
    const response = new NextResponse(null, { status: 204, headers })
    response.cookies.delete(askCookie)
    return response
  } catch {
    return NextResponse.json({ error: '로그아웃하지 못했습니다. 다시 시도해 주세요.' }, { status: 503, headers })
  }
}
