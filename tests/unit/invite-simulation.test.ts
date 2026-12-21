import {expect,it,vi} from 'vitest'
import {simulateInvites} from '@/lib/invite-simulation'
import {guardianContacts,inviteContacts,type Member} from '@/lib/notice-center'

const member:Member={id:'sample',name:'테스트',phone:'010-****-1111',classIds:['demo'],status:'미가입',verified:'',linked:false,confirmed:false,parents:[],invited:false,
  guardians:guardianContacts({mother_phone:'01022222222',father_phone:'01033333333'},[])}
const family=[...inviteContacts([member],'student'),...inviteContacts([member],'parent')]
it.each(family)('simulates both outcomes for $role without external requests',contact=>{
  const network=vi.fn(()=>{throw Error('unexpected network')})
  vi.stubGlobal('fetch',network)
  try{
    for(const scenario of ['success','failure'] as const){
      const [result]=simulateInvites([contact],[member],scenario)
      expect(result.ok).toBe(scenario==='success')
      expect(result.phone).toBe(contact.phone)
      expect(result.template).toBe(contact.role==='student'?'invite':'guardian')
      expect(result.plan?.channel).toBe('kakao')
      expect(result.plan?.kakaoOptions.disableSms).toBe(true)
      expect(result.plan?.text).toContain(contact.role==='student'?'join?invite=mock':'guardian='+contact.role)
      if(!result.ok)expect(result.detail).toContain('문자 미발송')
    }
    expect(network).not.toHaveBeenCalled()
  }finally{vi.unstubAllGlobals()}
})
it('refreshes selected contacts and isolates invalid numbers in a batch',()=>{
  const updated={...member,phone:'010-****-4444',guardians:guardianContacts({mother_phone:'bad',father_phone:'01055555555'},[])}
  const results=simulateInvites(family,[updated],'success')
  expect(results.map(r=>r.phone)).toEqual(['010-****-4444',undefined,'010-****-5555'])
  expect(results.map(r=>r.ok)).toEqual([true,false,true])
  expect(results[1].detail).toContain('명부 번호')
  expect(results[1].plan).toBeUndefined()
  expect(simulateInvites(family,[{...member,status:'번호 없음'}],'success')[0].ok).toBe(false)
  expect(simulateInvites(family,[],'success').every(r=>!r.ok&&!r.plan)).toBe(true)
})
