'use server'

import QRCode from 'qrcode'
import { revalidatePath } from 'next/cache'
import { courseToken } from '@/lib/course-access'
import { directPortalEnabled } from '@/lib/direct-portal'
import { classSignupPath } from '@/lib/course-class-signup'
import { noticeOwner } from './notice-data'

export type ClassQrState = { url?: string; image?: string; expiresAt?: string; message?: string }

export async function manageClassQr(classId: string, _: ClassQrState, form: FormData): Promise<ClassQrState> {
  try {
    const { teacher, classes, db } = await noticeOwner()
    if (!directPortalEnabled || !classes.some(row => row.id === classId)) return { message: '이 반의 가입 QR을 열 수 없어요.' }
    if (form.get('mode') === 'close') {
      const { error } = await db.from('course_class_qr').delete().eq('class_id', classId)
      if (error) throw error
      revalidatePath('/dashboard/'+classId)
      return { message: '반 QR 가입을 닫았어요.' }
    }
    const week = form.get('week')
    if (typeof week !== 'string' || !/^[a-f0-9-]{36}$/i.test(week)) return { message: '수강 시작 주차를 선택해 주세요.' }
    const token = courseToken()
    const url = 'https://student.chujihye.com' + classSignupPath + '?qr=' + token
    const image = await QRCode.toDataURL(url, { width: 256, margin: 3 })
    const expiresAt = new Date(Date.now() + 4 * 60 * 60_000).toISOString()
    const { error } = await db.rpc('open_course_class_qr', { p_teacher: teacher, p_class: classId, p_week: week, p_token: token, p_expires: expiresAt })
    if (error) throw error
    revalidatePath('/dashboard/'+classId)
    return { url, image, expiresAt }
  } catch {
    return { message: '가입 QR을 변경하지 못했어요. 잠시 후 다시 시도해 주세요.' }
  }
}
