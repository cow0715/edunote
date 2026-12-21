import {vi,it,expect} from 'vitest'
import {NextRequest} from 'next/server'
import {randomUUID} from 'node:crypto'
import {createClient} from '@supabase/supabase-js'
import {parseEnv} from 'node:util'
import {readFileSync} from 'node:fs'
const jar=vi.hoisted(()=>new Map<string,string>())
vi.mock('next/cache',()=>({revalidatePath:vi.fn()}))
vi.mock('@/lib/course-retry-delivery',()=>({dispatchHomeworkNotice:vi.fn(),dispatchMockNotice:vi.fn()}))
vi.mock('server-only',()=>({}))
vi.mock('next/headers',()=>({cookies:async()=>({get:(n:string)=>({value:jar.get(n)}),set:(n:string,v:string)=>jar.set(n,v),delete:(n:string)=>jar.delete(n),getAll:()=>Array.from(jar,([name,value])=>({name,value}))})}))
import {POST} from '@/app/api/auth/staff/route'
import {GET} from '@/app/api/auth/course/[step]/route'
import {POST as emailLogin} from '@/app/api/auth/login/route'
import {staffClasses,courseToken,hashToken,sessionCookie} from '@/lib/course-access'
it.skipIf(process.env.EDUNOTE_STAFF_DEV_TEST!=='1')('checks the staff login flow against disposable dev records',async()=>{
  for(const [key,value] of Object.entries(parseEnv(readFileSync('.env.local','utf8'))))vi.stubEnv(key,value)
  const url=process.env.NEXT_PUBLIC_SUPABASE_URL!
  if(url!=='https://otlyfjciikngdoazjusq.supabase.co')throw Error('dev only')
  const db=createClient(url,process.env.SUPABASE_SERVICE_ROLE_KEY!,{auth:{persistSession:false,autoRefreshToken:false}})
  vi.stubEnv('EDUNOTE_DOMAIN','chujihye.com')
  vi.stubEnv('COURSE_KAKAO_REST_KEY','mock')
  const origin='https://admin.chujihye.com'
  const email='qa-'+randomUUID()+'@example.com', password=randomUUID()+'aA9!'
  const req=(mode:string)=>new NextRequest(origin+'/api/auth/staff',{method:'POST',headers:{origin,'Content-Type':'application/json'},body:JSON.stringify({mode,email,password})})
  const id=Date.now()*1000
  let kakao=id
  let invitePhone:string|undefined
  const real=global.fetch
  vi.stubGlobal('fetch',(input:RequestInfo|URL,opts?:RequestInit)=>String(input).startsWith('https://kauth.kakao.com/')?Promise.resolve(Response.json({access_token:'test'})):String(input).startsWith('https://kapi.kakao.com/')?Promise.resolve(Response.json({id:kakao,kakao_account:{phone_number:invitePhone}})):real(input,opts))
  const login=async(mode:string)=>{
    const r=await POST(req(mode))
    const data=await r.json()
    if(!data.url)throw Error(data.error)
    const state=new URL(data.url).searchParams.get('state')
    const out=await GET(new NextRequest(origin+'/api/auth/kakao/callback?code=test&state='+state),{params:Promise.resolve({step:'callback'})})
    return out.headers.get('location')?.replace(origin,'')
  }
  const user=await db.auth.admin.createUser({email,password,email_confirm:true})
  if(user.error)throw Error(user.error.message)
  const uid=user.data.user.id
  let cid='',tid=''
  try{
    const t=await db.from('teacher').insert({auth_id:uid,email,name:'QA Staff Login',approval_status:'approved'}).select('id').single()
    if(t.error)throw Error(t.error.message)
    tid=t.data.id
    expect((await emailLogin(req('email'))).ok).toBe(true)
    jar.clear()
    expect(await login('link')).toBe('/dashboard')
    expect([...jar.keys()].some(k=>k.includes('auth-token'))).toBe(true)
    jar.clear()
    expect(await login('staff')).toBe('/dashboard')
    jar.clear()
    kakao++
    expect(await login('link')).toBe('/login?staff=duplicate')
    expect(await login('staff')).toBe('/login?staff=denied')
    const c=await db.from('class').insert({teacher_id:tid,name:'QA Staff Login',start_date:'2026-12-01',end_date:'2027-02-28'}).select('id').single()
    if(c.error)throw Error(c.error.message)
    cid=c.data.id
    // Act only on rows owned by this disposable QA teacher. Never use real recipients.
    const {courseAction}=await import('@/app/course/actions')
    const {CourseManagement}=await import('@/components/course/course-management')
    const {isValidElement}=await import('react')
    // Execute server components, stopping at client component boundaries.
    async function inspect(node:unknown,views:Map<string,Record<string,unknown>[]>){
      if(Array.isArray(node)){
        for(const child of node)await inspect(child,views)
      }else if(isValidElement<Record<string,unknown>>(node)){
        const type=node.type
        if(typeof type==='function'&&type.constructor.name==='AsyncFunction'){
          const server=type as (props:Record<string,unknown>)=>Promise<unknown>
          await inspect(await server(node.props),views)
        }else{
          if(typeof type==='function')views.set(type.name,[...views.get(type.name)??[],node.props])
          await inspect(node.props.children,views)
        }
      }
    }
    const w=await db.from('week').insert({class_id:cid,week_number:1,start_date:'2026-12-10'}).select('id').single().throwOnError()
    const student=await db.from('student').insert({teacher_id:tid,name:'QA Student'}).select('id').single().throwOnError()
    const studentId=student.data.id,weekId=w.data.id
    await db.from('class_student').insert({class_id:cid,student_id:studentId,joined_at:'2026-12-01'}).throwOnError()
    const act=async(op:string,values:Record<string,string>)=>{
      const form=new FormData()
      for(const [key,value] of Object.entries({op,classId:cid,weekId,...values}))form.set(key,value)
      return courseAction({ok:false,message:''},form)
    }
    jar.clear()
    expect((await emailLogin(req('email'))).ok).toBe(true)
    const expectSuccess=async(p:ReturnType<typeof act>)=>{
      const result=await p
      expect(result.ok,result.message).toBe(true)
    }
    await expectSuccess(act('weekTasks',{tasks:'QA'}))
    const exam:Record<string,string>={size:'12',title:'QA Mock'}
    for(let i=0;i<12;i++){
      exam['answer'+i]='1';exam['points'+i]='2';exam['type'+i]='QA'
    }
    await expectSuccess(act('exam',exam))
    const previous=(await db.from('week').select('course_policy').eq('id',weekId).single().throwOnError()).data.course_policy
    const policy={mock:'open',vocab:'open',parent:'after'}
    await expectSuccess(act('weekPolicy',{...policy,previousPolicy:JSON.stringify(previous)}))
    jar.clear()
    const invitation=courseToken()
    const assistantPhone='01000007831'
    await db.from('course_membership').insert({
      class_id:cid,assistant_name:'QA 조교',assistant_phone:assistantPhone,
      assistant_link_hash:hashToken(invitation),invite_expires:new Date(Date.now()+600000).toISOString(),
    }).throwOnError()
    const accept=async()=>{
      const start=await GET(new NextRequest(origin+'/api/auth/kakao/login?role=assistant&assistantInvite='+invitation),{params:Promise.resolve({step:'login'})})
      const authorize=new URL(start.headers.get('location')!)
      expect(authorize.searchParams.get('scope')).toBe('phone_number')
      expect(authorize.href).not.toContain(invitation)
      const out=await GET(new NextRequest(origin+'/api/auth/kakao/callback?code=test&state='+authorize.searchParams.get('state')),{params:Promise.resolve({step:'callback'})})
      return out.headers.get('location')?.replace(origin,'')
    }
    expect(await accept()).toBe('/course/assistant-invite?result=phone')
    invitePhone='01000007832'
    expect(await accept()).toBe('/course/assistant-invite?result=mismatch')
    invitePhone=assistantPhone
    expect(await accept()).toBe('/course/manage?role=assistant&classId='+cid)
    expect(await accept()).toBe('/course/assistant-invite?result=expired')
    invitePhone=undefined
    jar.clear()
    expect(await login('staff')).toBe('/course/manage?role=assistant')
    expect([...jar.keys()].some(k=>k.includes('auth-token'))).toBe(false)
    const access=await staffClasses(true)
    expect(access.teacher).toBe(false)
    expect(access.classes.map(c=>c.id)).toEqual([cid])
    if(process.env.EDUNOTE_STAFF_INVITE_ONLY==='1')return
    const assistant={role:'assistant',studentId}
    const params={classId:cid,weekId,role:'assistant'}
    await expect(CourseManagement({params,embedded:true})).rejects.toThrow('수업 접근 권한')
    const assistantPage=await CourseManagement({params})
    const panels=new Map<string,Record<string,unknown>[]>()
    await inspect(assistantPage,panels)
    expect(panels.get('AssistantAttendance')?.[0].students).toEqual([{id:studentId,name:'QA Student',status:''}])
    expect(panels.has('ExamKeyForm')).toBe(false)
    expect(panels.has('Correction')).toBe(false)
    expect((await act('weekTasks',{role:'assistant',tasks:'forbidden'})).ok).toBe(false)
    await expectSuccess(act('attendance',{...assistant,date:'2026-12-10',attendance:'late'}))
    const sheet={...assistant,revision:'-1',submitted:'yes',taskVersion:'["QA"]',doneTask:'QA'}
    await expectSuccess(act('homeworkSheet',sheet))
    expect((await act('homeworkSheet',sheet)).ok).toBe(false)
    await expectSuccess(act('activity',{...assistant,kind:'question',title:'QA question'}))
    await expectSuccess(act('activity',{...assistant,kind:'makeup',title:'QA makeup',url:'https://example.com/qa'}))
    const q=(await db.from('course_activity').select('id,updated_at').eq('week_id',weekId).eq('kind','question').single().throwOnError()).data
    await expectSuccess(act('review',{role:'assistant',activity:q.id,version:q.updated_at,state:'confirmed',staff_note:'QA answer'}))
    expect((await db.from('attendance').select('status').eq('class_id',cid).eq('student_id',studentId).single().throwOnError()).data.status).toBe('late')
    await db.from('course_session').delete().eq('token_hash',hashToken(jar.get(sessionCookie)!))
    jar.clear()
    expect((await emailLogin(req('email'))).ok).toBe(true)
    await expectSuccess(act('weekPolicy',{mock:'ended',vocab:'ended',parent:'after',previousPolicy:JSON.stringify(policy)}))
    expect((await db.from('week').select('course_policy').eq('id',weekId).single().throwOnError()).data.course_policy).toEqual({mock:'ended',vocab:'ended',parent:'after'})
    const results=new Map<string,Record<string,unknown>[]>()
    await inspect(await CourseManagement({params:{classId:cid,weekId,tab:'results'},embedded:true}),results)
    expect(results.get('WeekOverview')?.[0].rows).toMatchObject([{id:studentId,attendance:'late',homework:'완료'}])
    expect(results.get('WeekOverview')?.[0].questions).toBe(0)
    jar.clear()
    await db.from('teacher').update({approval_status:'pending'}).eq('id',tid).throwOnError()
    kakao=id
    expect(await login('staff')).toBe('/login?staff=denied')
  }finally{
    await db.from('course_session').delete().eq('kakao_id',String(id+1))
    if(cid)await db.from('class').delete().eq('id',cid).throwOnError()
    if(tid)await db.from('teacher').delete().eq('id',tid).throwOnError()
    const gone=await db.auth.admin.deleteUser(uid)
    vi.unstubAllGlobals()
    vi.unstubAllEnvs()
    if(gone.error)throw Error(gone.error.message)
  }
},150000)
