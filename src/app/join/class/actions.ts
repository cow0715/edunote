'use server'

import { schoolById } from '@/lib/school-directory'
import { cookies, headers } from 'next/headers'
import { redirect } from 'next/navigation'
import { scheduleAttendance } from '@/lib/attendance-delivery'
import { classSignupToken } from '@/lib/course-class-signup'
import { studentAccount, courseToken, cookieOptions, hashToken } from '@/lib/course-access'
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

type ScanResult = {
  message:string
  login?:string
  time?:string
  retry?:boolean
  choices?:{id:string;label:string;time:string}[]
}

export async function checkIn(qr:string,target?:string):Promise<ScanResult>{
  if(target!==undefined && (typeof target!=='string'||!target||target.length>36))return {message:'다시 스캔해 주세요.'}
  if(!classSignupToken.test(qr)||siteFor((await headers()).get('origin')??'')!=='student')return {message:'교실 QR을 다시 스캔해 주세요.'}
  const student=await studentAccount()
  if(!student)return {message:'로그인이 만료됐어요. 다시 로그인해 주세요.',login:kakaoLogin+'?returnTo='+encodeURIComponent('/join/class?qr='+qr)}
  const {data,error}=await createServiceClient().rpc('scan_lesson_attendance',{p_token:qr,p_student:student,p_target:target??null})
  if(error||!data)throw Error('출석 확인 실패')
  if(data.status==='choose')return {message:'어느 수업에 출석할까요?',choices:data.choices}
  if(data.status==='changed')return {message:'신청 내역이나 출석 시간이 바뀌었어요. 다시 스캔해 주세요.'}
  if(data.kind==='clinic'){
    if(data.status==='review')return {message:'클리닉 결석 기록이 있어요. 선생님께 확인을 요청해 주세요.'}
    return {time:String(data.time),message:data.status==='duplicate'?'이미 클리닉에 출석했어요':'클리닉 출석을 완료했어요'}
  }
  if(data.status==='present'||data.status==='late'){
    scheduleAttendance([{id:data.id,revision:0}])
    return {time:String(data.time),message:data.status==='late'?'지각으로 기록했어요':'출석을 완료했어요'}
  }
  switch(data.status){
    case 'duplicate': return {time:String(data.time),message:'이미 출석했어요'}
    case 'review': return {message:'결석 기록이 있어요. 선생님께 출석 확인을 요청해 주세요.'}
    case 'holiday': return {message:'오늘은 이 반의 정규수업이나 신청한 클리닉이 없어요.'}
    case 'outside': return {message:'지금은 출석 가능한 시간이 아니에요.'}
    case 'other': return {message:'이 반의 수강생이 아니에요.'}
    default: return {message:'사용할 수 없는 QR이에요. 선생님께 문의해 주세요.'}
  }
}
