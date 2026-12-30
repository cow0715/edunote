import {afterEach,beforeEach,expect,it,vi} from 'vitest'
import {createHash} from 'node:crypto'
import {currentSignupKey,signupRecord,signupAccount,signupReceipts} from '@/lib/signup-history'

const getMessages=vi.hoisted(()=>vi.fn())
vi.mock('server-only',()=>({}))
vi.mock('solapi',()=>({SolapiMessageService:class {getMessages=getMessages}}))
beforeEach(()=>{
  getMessages.mockReset()
  vi.stubEnv('VERCEL_ENV','production')
  vi.stubEnv('COURSE_REVIEW_TEACHER_ID','owner')
  vi.stubEnv('SOLAPI_API_KEY','dummy')
  vi.stubEnv('SOLAPI_API_SECRET','dummy')
})
afterEach(()=>vi.unstubAllEnvs())
const person={id:'s',phone:'01000000000',mother_phone:'01000000001',father_phone:'01000000002'}
const accounts={members:[{student_id:'s',kakao_id:'1'}],contacts:[
  {student_id:'s',relation:'mother',roster_phone:person.mother_phone,kakao_id:'2'},
  {student_id:'other',relation:'father',roster_phone:person.father_phone,kakao_id:'3'},
]}
const entry=(role:'mother'|'father',mid:string)=>({
  student_id:'s',detail:'accepted|보호자 · 가입 안내 · '+mid,
  event_key:'signup-v1:'+role+':'+createHash('sha256').update('s:'+person[role==='mother'?'mother_phone':'father_phone']).digest('hex').slice(0,16),
})
it('shows delivery for both parents but only the connected account as registered',async()=>{
  const mother=entry('mother','a'),father=entry('father','b')
  getMessages.mockResolvedValue({messageList:{b:{statusCode:'4000'},a:{statusCode:'4000'}}})
  const result=await signupReceipts([mother,father],'owner')
  expect(getMessages).toHaveBeenCalledWith({messageIds:['a','b'],limit:2})
  expect([result.get(mother)?.status,result.get(father)?.status]).toEqual(['delivered','delivered'])
  expect(signupAccount(mother,person,accounts)).toBe('가입 완료')
  expect(signupAccount(father,person,accounts)).toBe('미가입')
  expect(signupAccount({...father,event_key:'signup-v1:student:qr-complete'},person,accounts)).toBe('가입 완료')
  expect(signupAccount(mother,{...person,mother_phone:person.father_phone},accounts)).toMatch(/번호 변경/)
  expect(signupAccount(father,person)).toBe('가입 확인 필요')
})
it('does not infer delivery from acceptance, missing results or a provider error',async()=>{
  const rows=['a','b','c','d'].map(id=>entry('mother',id))
  getMessages.mockResolvedValueOnce({messageList:{a:{statusCode:'2000'},b:{statusCode:'3107'},c:{statusCode:'3000'}}})
  const results=await signupReceipts(rows,'owner')
  expect(rows.map(row=>results.get(row)?.status)).toEqual(['accepted','failed','accepted','unknown'])
  expect(results.get(rows[1])?.reason).toContain('3107')
  getMessages.mockRejectedValueOnce(Error('offline'))
  expect((await signupReceipts(rows,'owner')).get(rows[0])?.status).toBe('unknown')
})
it('limits provider requests to pending message IDs for the configured production owner',async()=>{
  const row=entry('father','m')
  const done={...row,detail:'delivered|아버지 · 가입 안내 · m'}
  const failed={...row,detail:'failed|아버지 · 가입 안내'}
  const missing={...row,detail:'unknown|아버지 · 가입 안내'}
  const results=await signupReceipts([done,failed,missing],'owner')
  expect([...results.values()].map(v=>v.status)).toEqual(['delivered','failed','unknown'])
  await signupReceipts([row],'other')
  vi.stubEnv('VERCEL_ENV','preview')
  await signupReceipts([row],'owner')
  expect(getMessages).not.toHaveBeenCalled()
})
it('isolates lookup failures between batches and deduplicates ids',async()=>{
  const rows=Array.from({length:51},(_,i)=>entry('mother','id'+i))
  getMessages.mockRejectedValueOnce(Error('offline')).mockResolvedValueOnce({messageList:{id50:{statusCode:'4000'}}})
  const results=await signupReceipts([...rows,{...rows[50]}],'owner')
  expect(getMessages).toHaveBeenCalledTimes(2)
  expect(results.get(rows[0])?.status).toBe('unknown')
  expect(results.get(rows[50])?.status).toBe('delivered')
})

it('matches only the current recipient and keeps QR completion separate',()=>{
  const row=entry('mother','m')
  expect(currentSignupKey(row,person)).toEqual({key:'s:mother',retryable:false})
  expect(currentSignupKey(row,{...person,mother_phone:person.father_phone})).toBeUndefined()
  expect(currentSignupKey({...row,event_key:'signup-v1:student:qr-complete'},person)).toBeUndefined()
  const student={...row,event_key:'signup-v1:student:'+createHash('sha256').update('s:'+person.phone).digest('hex').slice(0,16)}
  expect(currentSignupKey(student,person)?.key).toBe('s:student')
})

it('allows retry only for a failed dispatch claim, never a failed receipt or legacy entry',()=>{
  const failed={...entry('father','f'),detail:'failed|아버지 · 가입 안내'}
  expect(currentSignupKey(failed,person)?.retryable).toBe(true)
  expect(currentSignupKey({...failed,event_key:'signup-v1:father'},person)?.retryable).toBe(false)
  for(const status of ['accepted','delivered','unknown','failed'])
    expect(signupRecord('date',status,false).blocked).toBe(true)
  expect(signupRecord('date','failed',true)).toEqual({label:'발송 실패',blocked:false,requestedAt:'date'})
})
