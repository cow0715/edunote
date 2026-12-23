import { cookies } from 'next/headers'
import { NextResponse } from 'next/server'
import { createServiceClient } from '@/lib/supabase/service'
import { createClient } from '@/lib/supabase/server'
import { sessionCookie, hashToken } from '@/lib/course-access'

export async function finishStaff(mode:string,state:string,id:string,callback:string){
  const db=createServiceClient()
  const jar=await cookies()
  const go=(path:string)=>NextResponse.redirect(new URL(path,callback))
  const retry=()=>go('/login?staff=retry')
  const deny=()=>go('/login?staff=denied')
  const server=await createClient()
  const current=await server.auth.getUser()
  if(current.data.user)return go('/dashboard')
  let uid:string|undefined
  if(mode==='link'){
    const claim=await db.from('staff_link_request').delete().eq('state_hash',hashToken(state))
      .gt('expires_at',new Date().toISOString()).select('auth_id').single()
    if(!claim.data||claim.error)return retry()
    uid=claim.data.auth_id
  }else{
    const link=await db.from('staff_kakao').select('auth_id').eq('kakao_id',id).maybeSingle()
    if(link.error)return retry()
    uid=link.data?.auth_id
  }
  if(!uid)return deny()
  const teacher=await db.from('teacher').select('id').eq('auth_id',uid).eq('approval_status','approved').single()
  if(!teacher.data||teacher.error)return deny()
  const account=await db.auth.admin.getUserById(uid)
  const user=account.data.user
  if(!user?.email||!user.email_confirmed_at||user.factors?.some(f=>f.status==='verified')||
    (user.banned_until&&Date.parse(user.banned_until)>Date.now()))return deny()
  if(mode==='link'){
    const saved=await db.from('staff_kakao').insert({auth_id:uid,kakao_id:id})
    if(saved.error)return saved.error.code==='23505'?go('/login?staff=duplicate'):retry()
  }
  // Server-only exchange. Do not send an email or return the proof to the browser.
  const proof=await db.auth.admin.generateLink({type:'magiclink',email:user.email})
  if(proof.error||proof.data.user.id!==uid||!proof.data.properties.hashed_token)return retry()
  const result=await server.auth.verifyOtp({type:'email',token_hash:proof.data.properties.hashed_token})
  if(result.error||result.data.user?.id!==uid){
    if(result.data.session)await server.auth.signOut({scope:'local'})
    return retry()
  }
  jar.delete(sessionCookie)
  return go('/dashboard')
}
