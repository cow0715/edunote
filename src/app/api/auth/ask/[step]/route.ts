import { NextRequest, NextResponse } from 'next/server'
import { finishAsk, startAsk } from '../oauth'

export async function GET(req:NextRequest,{params}:{params:Promise<{step:string}>}) {
  const {step}=await params
  if(step!=='login'&&step!=='callback')return new NextResponse(null,{status:404})
  const key=process.env.COURSE_KAKAO_REST_KEY
  const callback=process.env.NODE_ENV==='production'
    ? 'https://chujihye.com/api/auth/ask/callback'
    : process.env.HOMEPAGE_ASK_REDIRECT_URI
  if(!key||!callback)return new NextResponse(null,{status:503,headers:{'Cache-Control':'no-store'}})
  return step==='login'?startAsk(req,key,callback):finishAsk(req,key,callback)
}
