import {it,expect,vi,afterEach} from 'vitest'
import {newOtp,otpDigest,smsReleased} from '@/lib/course-otp'
import {parentLifetime} from '@/lib/parent-session'

afterEach(()=>vi.unstubAllEnvs())
it('requires an explicit release for enrolment SMS and binds codes to the challenge',()=>{
  vi.stubEnv('COURSE_SIGNUP_SMS_RELEASE','')
  vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY','test')
  expect(smsReleased()).toBe(false)
  expect(newOtp()).toMatch(/^\d{6}$/)
  expect(otpDigest('a','012345')).not.toBe(otpDigest('b','012345'))
  expect(otpDigest('a','012345')).toHaveLength(64)
  expect(()=>otpDigest('a','12345')).toThrow()
  expect(parentLifetime).toBe(30*86400)
})
