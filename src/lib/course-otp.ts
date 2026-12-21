import {courseSmsEnabled} from '@/lib/course-channel-policy'
import {createHmac,randomInt} from 'node:crypto'

export function newOtp(){
  return randomInt(1000000).toString().padStart(6,'0')
}
export function otpDigest(token:string,code:string){
  const key=process.env.SUPABASE_SERVICE_ROLE_KEY
  if(!key||!/^\d{6}$/.test(code)||!token)throw Error('인증번호 형식을 확인하세요.')
  return createHmac('sha256',key).update('course-otp-v1|'+token+'|'+code).digest('hex')
}
export function smsReleased(){
  return courseSmsEnabled() && process.env.COURSE_SIGNUP_SMS_RELEASE==='approved'&&
    !!(process.env.SOLAPI_API_KEY&&process.env.SOLAPI_API_SECRET&&process.env.SOLAPI_SENDER)
}
