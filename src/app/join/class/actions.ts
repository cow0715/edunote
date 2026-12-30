'use server'

import { schoolById } from '@/lib/school-directory'
import { cookies, headers } from 'next/headers'
import { redirect } from 'next/navigation'
import { saveArrival, savedArrival } from '@/lib/course-qr-receipt'
import { processArrival, type ScanResult } from '@/lib/course-qr-arrival'
import { classSignupToken } from '@/lib/course-class-signup'
import { studentAccount, courseToken, cookieOptions, hashToken, sessionCookie } from '@/lib/course-access'
import { createServiceClient } from '@/lib/supabase/service'
import { kakaoLogin, siteFor } from '@/lib/portal-urls'
import { koreanKakaoMobile } from '@/lib/course-kakao-phone'
import { classSignupCookie, classSignupInfo } from '@/lib/course-class-signup'

export async function startClassSignup(_: string, form: FormData) {
  const origin = (await headers()).get('origin') ?? ''
  if (siteFor(origin) !== 'student') return '학생 가입 화면을 다시 열어 주세요.'
  const value = (key: string) => String(form.get(key) ?? '').trim()
  const qr = value('qr')
  const name = value('name')
  const school = schoolById(value('schoolId'))?.name
  if (!school) return '검색 결과에서 학교를 선택해 주세요.'
  const motherInput = value('motherPhone')
  const fatherInput = value('fatherPhone')
  const mother = koreanKakaoMobile(motherInput)
  const father = koreanKakaoMobile(fatherInput)
  if (!name || name.length > 60) return '이름을 확인해 주세요.'
  if ((!mother && !father) || (motherInput && !mother) || (fatherInput && !father)) {
    return '학부모 휴대폰 번호를 한 분 이상 정확히 입력해 주세요.'
  }
  if (mother && mother === father) return '어머니와 아버지의 휴대폰 번호를 서로 다르게 입력해 주세요.'
  const now = new Date()
  const db = createServiceClient()
  try {
    const info = await classSignupInfo(qr)
    if (!info?.date) return info?.message || '사용할 수 없는 QR이에요. 선생님께 문의해 주세요.'
    const token = courseToken()
    const { error } = await db.from('course_class_qr_draft').insert({
      token_hash: hashToken(token), qr_token: qr, name, school, mother_phone: mother, father_phone: father,
      expires_at: new Date(now.getTime() + 20 * 60_000).toISOString(),
    })
    if (error) throw error
    const jar = await cookies()
    jar.set(classSignupCookie, token, { ...cookieOptions, maxAge: 1200 })
  } catch {
    return '가입 정보를 저장하지 못했어요. 잠시 후 다시 시도해 주세요.'
  }
  redirect(kakaoLogin + '?classSignup=1')
}

export async function chooseFromReceipt(qr:string,target:string):Promise<ScanResult>{
  const result=await savedArrival(qr)
  if(!result?.choices?.some(choice=>choice.id===target)){
    return {message:'출석을 확인하려면 반 QR을 다시 스캔해 주세요.'}
  }
  return checkIn(qr,target)
}

export async function checkIn(qr:string,target?:string):Promise<ScanResult>{
  if(target!==undefined && (typeof target!=='string'||!target||target.length>36))return {message:'다시 스캔해 주세요.'}
  if(!classSignupToken.test(qr)||siteFor((await headers()).get('origin')??'')!=='student')return {message:'교실 QR을 다시 스캔해 주세요.'}
  const student=await studentAccount()
  if(!student)return {message:'로그인이 만료됐어요. 다시 로그인해 주세요.',login:kakaoLogin+'?returnTo='+encodeURIComponent('/join/class?qr='+qr)}
  const {data,error}=await createServiceClient().rpc('scan_lesson_attendance',{p_token:qr,p_student:student,p_target:target??null})
  if(error||!data)throw Error('출석 확인 실패')
  const result=processArrival(data)
  if(target && (await savedArrival(qr))?.choices){
    const session=(await cookies()).get(sessionCookie)?.value
    if(session)await saveArrival(qr,session,result)
  }
  return result
}
