import * as policy from '@/lib/course-channel-policy'
import {vi,it,expect} from 'vitest'
import {NextRequest} from 'next/server'
import {otpDigest,smsReleased} from '@/lib/course-otp'
import {randomUUID} from 'node:crypto'
import {createClient} from '@supabase/supabase-js'
import {parseEnv} from 'node:util'
import {readFileSync} from 'node:fs'
const jar=vi.hoisted(()=>new Map<string,string>())
vi.mock('next/cache',()=>({revalidatePath:vi.fn()}))
vi.mock('@/lib/course-retry-delivery',()=>({dispatchHomeworkNotice:vi.fn(),dispatchMockNotice:vi.fn()}))
vi.mock('server-only',()=>({}))
vi.mock('next/headers',()=>({cookies:async()=>({get:(n:string)=>({value:jar.get(n)}),set:(n:string,v:string)=>jar.set(n,v),delete:(n:string)=>jar.delete(n),getAll:()=>Array.from(jar,([name,value])=>({name,value}))})}))
import {GET} from '@/app/api/auth/course/[step]/route'
import {POST} from '@/app/api/homepage/logout/route'
import {logoutNonce,askCookie} from '@/app/api/homepage/ask-session'
import {canReadReport} from '@/lib/parent-access'
import {parentCookie} from '@/lib/parent-session'
import {studentAccount,sessionCookie,hashToken,courseToken} from '@/lib/course-access'
it.skipIf(process.env.EDUNOTE_JOIN_DEV_TEST!=='1').each([true,false])('checks isolated accounts in development (SMS only=%s)',async smsOnly=>{
  jar.clear()
  if(smsOnly)vi.spyOn(policy,'courseSmsEnabled').mockReturnValue(true)
  for(const [key,value] of Object.entries(parseEnv(readFileSync('.env.local','utf8'))))vi.stubEnv(key,value)
  const url=process.env.NEXT_PUBLIC_SUPABASE_URL!
  if(url!=='https://otlyfjciikngdoazjusq.supabase.co')throw Error('dev only')
  vi.stubEnv('COURSE_SIGNUP_SMS_RELEASE','')
  expect(smsReleased()).toBe(false)
  const db=createClient(url,process.env.SUPABASE_SERVICE_ROLE_KEY!,{auth:{persistSession:false,autoRefreshToken:false}})
  vi.stubEnv('EDUNOTE_DOMAIN','chujihye.com')
  vi.stubEnv('COURSE_KAKAO_REST_KEY','mock')
  vi.stubEnv('HOMEPAGE_ASK_ENABLED','true')
  vi.stubEnv('COURSE_KAKAO_REDIRECT_URI','https://chujihye.com/api/auth/kakao/callback')
  const base=Date.now()*1000,share=randomUUID(),invite=courseToken()
  let id=base,phone='',profiles=0
  const real=global.fetch
  vi.stubGlobal('fetch',(input:RequestInfo|URL,opts?:RequestInit)=>{
    const u=String(input)
    if(u.startsWith('https://kauth.kakao.com/'))return Promise.resolve(Response.json({access_token:'test'}))
    if(u.startsWith('https://kapi.kakao.com/v1/user/access_token_info'))return Promise.resolve(Response.json({id,expires_in:999}))
    if(u.startsWith('https://kapi.kakao.com/v2/user/me')){
      profiles++
      return Promise.resolve(Response.json({id,kakao_account:{phone_number:phone||undefined}}))
    }
    if(u.includes('solapi'))throw Error('no sends')
    return real(input,opts)
  })
  const login=async(role:'student'|'parent'|'ask',number:string,resume=false)=>{
    id=base+(role==='parent'?1:0)
    phone=number
    const origin='https://'+(role==='ask'?'':role+'.')+'chujihye.com'
    const call=(step:string,q:string)=>GET(new NextRequest(origin+'/api/auth/kakao/'+step+'?'+q),{params:Promise.resolve({step})})
    const start=await call('login',role==='ask'?'intent=ask&view=write':role==='student'?(resume?'':'invite='+invite):'role=parent&'+(resume?'':'guardian=mother&')+'share='+share)
    expect(start.status).toBe(role==='ask'?302:307)
    const params=new URL(start.headers.get('location')!).searchParams
    expect(params.get('scope')).toBe(role==='ask'||resume?null:'phone_number')
    const end=await call('callback','state='+params.get('state')+'&code=mock')
    return end.headers.get('location')?.replace(origin,'')
  }
  const email='qa-'+randomUUID()+'@example.com'
  const user=await db.auth.admin.createUser({email,email_confirm:true})
  if(user.error)throw Error(user.error.message)
  const uid=user.data.user.id,tid=randomUUID(),cid=randomUUID(),sid=randomUUID()
  const student={id:sid,mother_phone:'01000001112'}
  const smsTargets=['01000001111','01000001112']
  const verifyLocal=async(index:number)=>{
    const guardian=courseToken()
    const token=hashToken(jar.get('course_verify')!)
    const step=async(op:string,code?:string)=>(await db.rpc('course_contact_step',{
      p_op:op,p_token:token,p_session:hashToken(jar.get(sessionCookie)!),
      p_guardian:hashToken(guardian),p_code:code?otpDigest(token,code):null,
    }).throwOnError()).data
    expect(await step('info')).toMatchObject({status:'ok',missing:true,tail:smsTargets[index].slice(-4)})
    expect(await step('verify','234567')).toMatchObject({status:'expired'})
    // Simulate provider acceptance, without calling any delivery API.
    expect(await step('send','234567')).toMatchObject({status:'ready',to:smsTargets[index]})
    expect(await step('verify','111111')).toMatchObject({status:'wrong'})
    if(index)expect(await canReadReport(student,true)).toBe(false)
    else expect(await studentAccount()).toBeNull()
    expect(await step('verify','234567')).toMatchObject({status:'linked'})
    expect(await step('verify','234567')).toMatchObject({status:'expired'})
    if(index)jar.set(parentCookie,guardian)
    const link=await db.from('course_contact_link').select('method,kakao_phone,roster_phone')
      .eq('student_id',sid).eq('relation',index?'mother':'student').single().throwOnError()
    expect(link.data).toEqual({method:'sms',kakao_phone:null,roster_phone:smsTargets[index]})
  }
  try{
    await db.from('teacher').insert({id:tid,auth_id:uid,email,name:'QA Login',approval_status:'approved'}).throwOnError()
    await db.from('class').insert({id:cid,teacher_id:tid,name:'QA Login',start_date:'2026-01-01',end_date:'2027-12-01'}).throwOnError()
    await db.from('student').insert({...student,teacher_id:tid,name:'가상학생',share_token:share,phone:'01000001111'}).throwOnError()
    await db.from('class_student').insert({class_id:cid,student_id:sid,joined_at:'2026-01-01'}).throwOnError()
    await db.from('course_membership').insert({student_id:sid,invite_hash:'phone:'+hashToken(invite),invite_expires:new Date(Date.now()+600000).toISOString()}).throwOnError()
    expect(await login('student','01000001113')).toBe(smsOnly?'/course/verify':'/course?login=mismatch')
    if(!smsOnly)expect(await login('student','')).toBe('/course?login=phone')
    expect(await studentAccount()).toBeNull()
    if(smsOnly){
      expect(await login('student','')).toBe('/course/verify')
      await verifyLocal(0)
    }else expect(await login('student','+82 10-0000-1111')).toBe('/')
    expect(await studentAccount()).toBe(sid)
    const m=await db.from('course_membership').select('kakao_phone').eq('student_id',sid).single()
    expect(m.data?.kakao_phone).toBe(smsOnly?null:'01000001111')
    const session=await db.from('course_session').select('signup_phone').eq('token_hash',hashToken(jar.get(sessionCookie)!)).single()
    expect(session.data?.signup_phone).toBeNull()
    expect(await login('parent','01000001114')).toBe(smsOnly?'/course/verify':'/share/'+share+'?login=mismatch&guardian=mother')
    if(!smsOnly){
      expect(await login('parent','')).toBe('/share/'+share+'?login=phone&guardian=mother')
      expect(jar.has('course_verify')).toBe(false)
    }
    expect(await canReadReport(student,true)).toBe(false)
    if(smsOnly){
      expect(await login('parent','')).toBe('/course/verify')
      await verifyLocal(1)
    }else expect(await login('parent','+82 10-0000-1112')).toBe('/')
    expect(await canReadReport(student,true)).toBe(true)
    expect(await canReadReport({...student,id:randomUUID()},true)).toBe(false)
    const before=profiles
    await db.from('student').update({phone:'01000001234'}).eq('id',sid).throwOnError()
    expect(await login('student','01000001235',true)).toBe('/')
    expect(await login('parent','01000001236',true)).toBe('/')
    expect(profiles).toBe(before)
    expect((await db.from('course_membership').select('kakao_phone').eq('student_id',sid).single()).data?.kakao_phone).toBe(smsOnly?null:'01000001111')
    expect(await canReadReport(student,true)).toBe(true)
    const week=randomUUID()
    await db.from('week').insert({id:week,class_id:cid,week_number:1}).throwOnError()
    for(const number of ['010-0000-5432',null,'02-1234-5678']){
      const test=randomUUID()
      await db.from('vocab_test').insert({id:test,week_id:week,title:'QA',is_active:true}).throwOnError()
      await db.from('course_vocab_check').insert({test_id:test,student_id:sid,marked_items:[],online_rounds:[[{verdict:'wrong',paper:true}]]}).throwOnError()
      await db.from('student').update({phone:number}).eq('id',sid).throwOnError()
      const claim=await db.rpc('claim_course_retry_notice',{p_test_id:test,p_student_id:sid}).returns<{phone:string}[]>().throwOnError()
      const record=await db.from('course_vocab_retry_notice').select('delivery_status').eq('test_id',test).single().throwOnError()
      expect(record.data?.delivery_status).toBe(number?.startsWith('010')?'sending':'no_phone')
      expect(Array.isArray(claim.data)?claim.data[0]?.phone:undefined).toBe(number?.startsWith('010')?'01000005432':undefined)
    }
    const previous=[jar.get(sessionCookie),jar.get(parentCookie)],count=profiles
    expect(await login('ask','')).toBe('/ask/write')
    expect(profiles).toBe(count)
    const origin='https://chujihye.com'
    const req=new NextRequest(origin+'/api/homepage/logout',{method:'POST',headers:{origin,'x-homepage':'ask',cookie:askCookie+'='+jar.get(askCookie)}})
    req.headers.set('x-ask-nonce',logoutNonce(req)!)
    expect((await POST(req)).status).toBe(204)
    expect([jar.get(sessionCookie),jar.get(parentCookie)]).toEqual(previous)
    expect(await studentAccount()).toBe(sid)
    expect(await canReadReport(student,true)).toBe(true)
    await db.from('student').update({mother_phone:'01000009999'}).eq('id',sid).throwOnError()
    expect(await login('parent','',true)).toBe('/share/'+share+'?login=connect')
    expect(await canReadReport({...student,mother_phone:'01000009999'},true)).toBe(false)
  }finally{
    if(smsOnly)await db.from('course_sms_limit').delete().in('recipient',smsTargets).gte('requested_at',new Date(base/1000).toISOString()).throwOnError()
    for(const table of ['course_contact_challenge','course_guardian_session','course_session','course_contact_link'])await db.from(table).delete().in('kakao_id',[String(base),String(base+1)]).throwOnError()
    await db.from('week').delete().eq('class_id',cid).throwOnError()
    await db.from('student').delete().eq('id',sid).throwOnError()
    await db.from('class').delete().eq('id',cid).throwOnError()
    await db.from('teacher').delete().eq('id',tid).throwOnError()
    await db.auth.admin.deleteUser(uid)
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
    vi.unstubAllEnvs()
  }
},120000)
