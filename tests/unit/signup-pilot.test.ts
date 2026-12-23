import {expect,it,vi,afterEach} from 'vitest'
import {createHash} from 'node:crypto'
import {validSelection,approvedSignup,pilotPhoneMatches,deliverOnce,type Pilot} from '@/lib/signup-pilot'
import type {Review} from '@/lib/talk-review'
import {sendSignupPilot,signupReadiness} from '@/components/course/pilot-actions'

const post=vi.hoisted(()=>vi.fn())
const owner=vi.hoisted(()=>vi.fn())
vi.mock('@/components/course/notice-data',()=>({noticeOwner:owner,noticeRoster:async()=>[{id:'s',classIds:['g'],status:'미가입',guardians:[{role:'mother'},{role:'father'}]}]}))
vi.mock('@/lib/course-retry-delivery',()=>({submitCourseAlimtalk:post,solapiDeliveryStatus:(c:string)=>c==='2000'?'accepted':'unknown'}))
vi.mock('next/cache',()=>({revalidatePath:vi.fn()}))
const phones={student:'01000000001',mother:'01000000002',father:'01000000003'}
const pilot:Pilot={student:'s',group:'g',channel:'pf',enabled:false,templates:{invite:'i',guardian:'p'},
  phones:Object.fromEntries(Object.entries(phones).map(([k,p])=>[k,createHash('sha256').update('s:'+k+':'+p).digest('hex')])) as Pilot['phones']}
function review(parent:boolean):Review{
  const origin='https://'+(parent?'parent':'student')+'.chujihye.com'
  const latest:Review['latest']={n:1,id:parent?'p':'i',origin,channel:'pf',category:'004001',image:'',status:'APPROVED',copy:{format:'plain',title:'',button:'로그인',url:origin+'/login',content:'가입 안내'}}
  return {latest,approved:latest}
}
afterEach(()=>{vi.unstubAllEnvs();vi.clearAllMocks()})
it('binds approval to the role, channel, ID, login URL and roster number',()=>{
  expect(validSelection(['student','student'])).toBe(false)
  expect(validSelection([])).toBe(false)
  expect(pilotPhoneMatches(pilot,'father',phones.mother)).toBe(false)
  expect(approvedSignup(pilot,'mother',review(false))).toBeNull()
  const r=review(true)
  r.latest.status='INSPECTING'
  expect(approvedSignup(pilot,'father',r)).toBeNull()
  r.latest.status='APPROVED'
  r.latest.copy.url='https://student.chujihye.com/login'
  expect(approvedSignup(pilot,'father',r)).toBeNull()
})
it('blocks the locked family and other students, routes three approved claims once and records each outcome',async()=>{
  for(const [k,v] of Object.entries({NODE_ENV:'production',VERCEL_ENV:'production',SOLAPI_API_KEY:'key',SOLAPI_API_SECRET:'secret',SOLAPI_KAKAO_PF_ID:'pf',COURSE_REVIEW_TEACHER_ID:'t'}))vi.stubEnv(k,v)
  const log=new Map<string,string>()
  const cfg={...pilot}
  const rows=[{scope:'signup-pilot',config:cfg},{scope:'review:invite',config:review(false)},{scope:'review:guardian',config:review(true)}]
  const table={
    select:()=>table,eq:()=>table,in:()=>({data:rows}),
    single:()=>({data:{phone:phones.student,mother_phone:phones.mother,father_phone:phones.father}}),
    match:()=>({data:[...log.keys()].map(event_key=>({event_key}))}),
    insert:({event_key,detail}:{event_key:string;detail:string})=>{log.set(event_key,detail);return {error:null}},
    update:({detail}:{detail:string})=>({match:({event_key}:{event_key:string})=>{log.set(event_key,detail);return table}})
  }
  owner.mockResolvedValue({teacher:'t',classes:[{id:'g'}],db:{from:()=>table}})
  await sendSignupPilot('s',['student'])
  cfg.enabled=true
  await sendSignupPilot('other',['student'])
  expect(post).not.toHaveBeenCalled()
  expect((await signupReadiness('s',['father']))?.ready).toBe(true)
  post.mockResolvedValueOnce(Response.json({messageId:'mid',statusCode:'2000'})).mockResolvedValueOnce(new Response('',{status:400})).mockRejectedValueOnce(Error('timeout'))
  await sendSignupPilot('s',['student','mother','father'])
  await sendSignupPilot('s',['student'])
  expect(post.mock.calls.map(([opts,to])=>[opts.templateId,to])).toEqual([['i',phones.student],['p',phones.mother],['p',phones.father]])
  expect([...log.values()].map(v=>v.split('|')[0])).toEqual(['accepted','failed','unknown'])
})
it('does not post when a competing request already claimed the recipient',async()=>{
  expect(await deliverOnce(async()=>false,post,()=> 'unknown',vi.fn())).toBe('duplicate')
  expect(post).not.toHaveBeenCalled()
})
