'use server'

import QRCode from 'qrcode'
import { revalidatePath } from 'next/cache'
import { courseToken } from '@/lib/course-access'
import { directPortalEnabled } from '@/lib/direct-portal'
import { classSignupPath } from '@/lib/course-class-signup'
import { noticeOwner } from './notice-data'

export type ClassQrState = { url?: string; image?: string; message?: string; week?:string|null; starts?:string; ends?:string; ready?:boolean }

export async function manageClassQr(classId:string, previous:ClassQrState, form:FormData):Promise<ClassQrState>{
  try {
    const { teacher, classes, db } = await noticeOwner()
    if (!directPortalEnabled || !classes.some(row=>row.id===classId)) return {message:'담당 반을 확인해 주세요.'}
    const mode=form.get('mode')
    const week=String(form.get('week')||'')
    const starts=String(form.get('starts')||''), ends=String(form.get('ends')||'')
    if(mode==='close'){
      const {error}=await db.from('course_class_qr').delete().eq('class_id',classId)
      if(error)throw error
      return {ready:true,message:'기존 QR을 폐기했어요.'}
    }
    if(mode==='save'||mode==='rotate'){
      if((starts||ends)&&(!starts||!ends||starts>=ends))return {...previous,message:'시작·종료 시간을 순서대로 모두 입력하거나 둘 다 비워 주세요.'}
      const {error}=await db.rpc('save_fixed_qr',{p_teacher:teacher,p_class:classId,p_week:week||null,p_token:courseToken(),p_rotate:mode==='rotate',p_starts:starts||null,p_ends:ends||null})
      if(error)throw error
      revalidatePath('/dashboard/'+classId)
    }
    const {data,error}=await db.from('course_class_qr').select('token,week_id,starts,ends,expires_at').eq('class_id',classId).maybeSingle()
    if(error)throw error
    if(data?.expires_at!=='infinity')return {ready:true,message:data?'고정 QR 발급 시 기존 임시 QR은 만료돼요.':''}
    const url='https://student.chujihye.com'+classSignupPath+'?qr='+data.token
    return {ready:true,url,image:await QRCode.toDataURL(url,{width:900,margin:4}),week:data.week_id,
      starts:data.starts?.slice(0,5),ends:data.ends?.slice(0,5),message:mode==='load'?'':'저장했어요.'}
  }catch{return {message:'QR을 확인하지 못했어요. 창을 다시 열어 주세요.'}}
}
