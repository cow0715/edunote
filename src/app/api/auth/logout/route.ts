import { createClient } from '@/lib/supabase/server'
import {cookies} from 'next/headers'
import {siteFor,reportChoice,requestOrigin} from '@/lib/portal-urls'
import {sessionCookie,hashToken} from '@/lib/course-access'
import {parentCookie} from '@/lib/parent-session'
import {createServiceClient} from '@/lib/supabase/service'
import {POST as endAsk} from '@/app/api/homepage/logout/route'
import { NextRequest,NextResponse } from 'next/server'

export async function POST(req:NextRequest) {
  const site=siteFor(requestOrigin(req))
  if(site==='homepage')return endAsk(req)
  if(site==='student'||site==='parent'||(site==='admin'&&req.nextUrl.searchParams.get('role')==='assistant')){
    if(req.headers.get('origin')!==requestOrigin(req))return new NextResponse(null,{status:403})
    const jar=await cookies()
    const guardian=site==='parent'
    const key=guardian?parentCookie:sessionCookie
    const value=jar.get(key)?.value
    if(value){
      const {error}=await createServiceClient().from(guardian?'course_guardian_session':'course_session').delete().eq('token_hash',hashToken(value))
      if(error)return NextResponse.json({ok:false},{status:500})
    }
    jar.delete(key)
    if(guardian)jar.delete(reportChoice)
    return NextResponse.json({ok:true})
  }
  const supabase = await createClient()
  await supabase.auth.signOut()

  return NextResponse.json({ ok: true })
}
