import { get } from 'node:http'
import {afterEach,expect,it,vi} from 'vitest'
import { NextRequest } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { randomUUID } from 'node:crypto'
import { parseEnv } from 'node:util'
import { readFileSync } from 'node:fs'
const jar=vi.hoisted(()=>new Map<string,string>())
vi.mock('server-only',()=>({}))
vi.mock('@/lib/direct-portal',()=>({directPortalEnabled:true}))
vi.mock('next/headers',()=>({cookies:async()=>({
  get:(key:string)=>({value:jar.get(key)}),
  set:(key:string,value:string)=>jar.set(key,value),
  delete:(key:string)=>jar.delete(key),
})}))
import { GET } from '@/app/api/auth/course/[step]/route'
import { sessionCookie, studentAccount } from '@/lib/course-access'
import { canReadReport } from '@/lib/parent-access'
import { parentCookie } from '@/lib/parent-session'

afterEach(()=>{jar.clear();vi.unstubAllGlobals();vi.unstubAllEnvs()})

it.skipIf(process.env.EDUNOTE_JOIN_DEV_TEST!=='1')('binds accounts and checks sibling access without invitation tokens on dev',async()=>{
  for(const [key,value] of Object.entries(parseEnv(readFileSync('.env.local','utf8'))))vi.stubEnv(key,value)
  const url=process.env.NEXT_PUBLIC_SUPABASE_URL
  if(url!=='https://otlyfjciikngdoazjusq.supabase.co')throw new Error('Dev DB only')
  const db=createClient(url,process.env.SUPABASE_SERVICE_ROLE_KEY!,{auth:{persistSession:false,autoRefreshToken:false}})
  vi.stubEnv('EDUNOTE_DOMAIN','chujihye.com')
  vi.stubEnv('COURSE_KAKAO_REST_KEY','mock')
  const base=Date.now()*1000,tid=randomUUID(),cid=randomUUID(),sid=randomUUID(),sibling=randomUUID()
  const studentPhone='010'+String(base).slice(-8)
  const guardianPhone='010'+String(base+1).slice(-8)
  const email='qa-'+randomUUID()+'@example.com'
  const {data:user,error}=await db.auth.admin.createUser({email,email_confirm:true})
  if(error)throw error
  const real=global.fetch
  let id=base, phone:string|undefined, profileRequests=0
  vi.stubGlobal('fetch',(input:RequestInfo|URL,opts?:RequestInit)=>{
    const u=String(input)
    if(u.startsWith('https://kauth.kakao.com/'))return Promise.resolve(Response.json({access_token:'test'}))
    if(u.startsWith('https://kapi.kakao.com/v1/user/access_token_info'))return Promise.resolve(Response.json({id}))
    if(u.startsWith('https://kapi.kakao.com/v2/user/me')){
      profileRequests++
      return Promise.resolve(Response.json({id,kakao_account:{phone_number:phone}}))
    }
    if(u.includes('solapi'))throw new Error('Sending disabled')
    return real(input,opts)
  })
  const complete=async(role:string,connect=false)=>{
    const origin='https://'+role+'.chujihye.com'
    const request=(step:string,query:string)=>GET(new NextRequest(origin+'/api/auth/kakao/'+step+'?'+query),{params:Promise.resolve({step})})
    const start=await request('login',connect?'connect=1':'')
    const oauth=new URL(start.headers.get('location')!)
    expect(oauth.searchParams.get('scope')).toBe(connect?'phone_number':null)
    expect(oauth.href).not.toContain('share=')
    const response=await request('callback','state='+oauth.searchParams.get('state')+'&code=mock')
    return response.headers.get('location')?.replace(origin,'')
  }
  async function assertHome(role:'student'|'parent',key:string,content:string,query=''){
    if(process.env.EDUNOTE_JOIN_HTTP_TEST!=='1')return
    const result=await new Promise<{status:number|undefined;path:string|undefined;text:string}>((resolve,reject)=>{
      get('http://127.0.0.1:3049/'+query,{headers:{
        host:role+'.edunote.localhost:3049',cookie:key+'='+jar.get(key),
      }},response=>{
        let text=''
        response.setEncoding('utf8').on('data',chunk=>{text+=chunk})
        response.on('end',()=>resolve({status:response.statusCode,path:response.headers.location,text}))
      }).on('error',reject)
    })
    expect(result.status,role+' home redirects to '+result.path).toBe(200)
    expect(result.text).toContain(content)
  }
  try{
    await db.from('teacher').insert({id:tid,auth_id:user.user!.id,email,name:'QA Direct',approval_status:'approved'}).throwOnError()
    await db.from('class').insert({id:cid,teacher_id:tid,name:'QA Direct',start_date:'2026-01-01',end_date:'2027-12-01'}).throwOnError()
    await db.from('student').insert([
      {id:sid,teacher_id:tid,name:'가상학생',share_token:randomUUID(),phone:studentPhone,mother_phone:guardianPhone},
      {id:sibling,teacher_id:tid,name:'가상형제',share_token:randomUUID(),mother_phone:guardianPhone},
    ]).throwOnError()
    await db.from('class_student').insert([sid,sibling].map(student_id=>({class_id:cid,student_id,joined_at:'2026-01-01'}))).throwOnError()
    expect(await complete('student')).toBe('/login?login=connect')
    expect(await complete('student',true)).toBe('/login?login=phone')
    phone='01099999999'
    expect(await complete('student',true)).toBe('/login?login=mismatch')
    phone=studentPhone
    expect(await complete('student',true)).toBe('/')
    expect(await studentAccount()).toBe(sid)
    await assertHome('student',sessionCookie,'가상학생')
    const count=profileRequests
    expect(await complete('student')).toBe('/')
    expect(profileRequests).toBe(count)
    id=base+1
    expect(await complete('parent')).toBe('/login?login=connect')
    phone=guardianPhone
    expect(await complete('parent',true)).toBe('/')
    expect(jar.has(parentCookie)).toBe(true)
    await assertHome('parent',parentCookie,'자녀 선택')
    await assertHome('parent',parentCookie,'학부모 리포트','?child='+sid)
    for(const studentId of [sid,sibling])expect(await canReadReport({id:studentId,mother_phone:guardianPhone},true)).toBe(true)
    expect(await canReadReport({id:randomUUID(),mother_phone:guardianPhone},true)).toBe(false)
    const children=await db.rpc('portal_guardian_children',{p_kakao:String(id)}).throwOnError()
    expect(children.data.map((child:{student_id:string})=>child.student_id).sort()).toEqual([sid,sibling].sort())
    id=base+2
    expect(await complete('parent',true)).toBe('/login?login=mismatch')
    id=base+1
    await db.from('student').update({mother_phone:'01000009999'}).eq('id',sid).throwOnError()
    expect(await canReadReport({id:sid,mother_phone:'01000009999'},true)).toBe(false)
    const remaining=await db.rpc('portal_guardian_children',{p_kakao:String(id)}).throwOnError()
    expect(remaining.data.map((child:{student_id:string})=>child.student_id)).toEqual([sibling])
  }finally{
    for(const table of ['course_guardian_session','course_session','course_contact_link'])await db.from(table).delete().in('kakao_id',[base,base+1,base+2].map(String)).throwOnError()
    await db.from('student').delete().in('id',[sid,sibling]).throwOnError()
    await db.from('class').delete().eq('id',cid).throwOnError()
    await db.from('teacher').delete().eq('id',tid).throwOnError()
    await db.auth.admin.deleteUser(user.user!.id)
  }
},120000)
