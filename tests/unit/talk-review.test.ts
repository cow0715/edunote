import {it,expect} from 'vitest'
import {defaults,validConfig} from '../../src/lib/notice-center'
import {copyFor,reconcile,registration,type Version} from '../../src/lib/talk-review'
const config=defaults()
const copy=copyFor(config,'mock')
const latest:Version={n:1,category:'003001',image:'',copy,status:'creating'}
const response={templateId:'TP1',channelId:'CH1',content:copy.content,status:'APPROVED' as const}
it('keeps parent and student invitations separate',()=>{
  expect(copyFor(config,'guardian')).toMatchObject({button:'보호자 계정 연결',url:'#{이동경로}'})
  expect(copyFor(config,'invite')).toMatchObject({button:'내 수업 연결하기',url:'#{이동경로}'})
  expect(copyFor(config,'guardian').content).toBe(config.parentInvite)
  expect(copyFor(config,'invite').content).not.toBe(config.parentInvite)
})
it('keeps each signup button with its own role and validates the saved addresses',()=>{
  const signupButtons={
    invite:{label:'내 수업 로그인',url:'https://student.chujihye.com/login'},
    guardian:{label:'리포트 로그인',url:'https://parent.chujihye.com/login'},
  }
  const draft={...config,signupButtons}
  expect(validConfig(draft)).toBe(true)
  expect(copyFor(draft,'invite')).toMatchObject({button:signupButtons.invite.label,url:signupButtons.invite.url})
  expect(copyFor(draft,'guardian')).toMatchObject({button:signupButtons.guardian.label,url:signupButtons.guardian.url})
  expect(validConfig({...draft,signupButtons:{invite:{label:'내 수업',url:'http://student.chujihye.com/login'}}})).toBe(false)
})
it('builds list and web links, requires ATA images',()=>{
  const v={...latest,copy:{...copy,format:'list' as const,button:'보기',url:'#{이동경로}'}}
  const data=registration('mock',v,'CH1','https://school.test')
  expect(data).toMatchObject({emphasizeType:'ITEM_LIST',buttons:[{linkMo:'https://school.test/#{이동경로}'}]})
  expect(()=>registration('mock',v,'CH1','')).toThrow()
  expect(()=>registration('mock',{...latest,copy:{...copy,format:'image'}},'CH1','')).toThrow()
})
it('preserves approved snapshot through pending, inspecting and rejection',()=>{
  const first=reconcile({latest},response,'CH1')
  const next={...response,templateId:'TP2'}
  const registered=reconcile({...first,latest:{...latest,n:2}},{...next,status:'PENDING'},'CH1')
  const waiting=reconcile(registered,{...next,status:'INSPECTING'},'CH1')
  const rejected=reconcile(waiting,{...next,status:'REJECTED',comments:[{isAdmin:true,content:'수정',dateCreated:'2026'}]},'CH1')
  expect(rejected.approved?.id).toBe('TP1')
  expect(rejected.latest.reason).toBe('수정')
  expect(reconcile(waiting,next,'CH1').approved?.id).toBe('TP2')
  expect(()=>reconcile(waiting,response,'CH1')).toThrow()
  expect(()=>reconcile(waiting,next,'CH2')).toThrow()
})

it('allows saved category codes but not demo selections',()=>{
  expect(validConfig({...config,categories:{mock:'003001'}})).toBe(true)
  expect(validConfig({...config,categories:{mock:'demo1'}})).toBe(false)
})
