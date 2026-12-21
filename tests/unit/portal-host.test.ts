import {it,expect,vi,afterEach} from 'vitest'
import {portalRoot,portalCallback,portalRole} from '@/lib/portal-host'
afterEach(()=>{vi.unstubAllEnvs()})
it('keeps Kakao state and sessions on the selected portal',()=>{
  vi.stubEnv('EDUNOTE_DOMAIN','example.co.kr')
  for(const [role,path] of [['student','/course'],['parent','/share'],['admin','/dashboard']]){
    const origin='https://'+role+'.example.co.kr'
    expect(portalRoot(origin)).toBe(path)
    expect(portalCallback(origin,'default')).toBe(role==='admin'?'default':origin+'/api/auth/course/callback')
  }
  for(const origin of ['https://parent.example.co.kr.fake','http://parent.example.co.kr','https://example.co.kr','https://student.example.co.kr:8443']){
    expect(portalRoot(origin)).toBeNull()
    expect(portalCallback(origin,'default')).toBe('default')
  }
  expect(portalRole('https://parent.example.co.kr','example.co.kr/')).toBeNull()
  vi.stubEnv('EDUNOTE_DOMAIN','')
  expect(portalRoot('https://student.example.co.kr')).toBeNull()
})
