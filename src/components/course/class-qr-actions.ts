'use server'

import QRCode from 'qrcode'
import { revalidatePath } from 'next/cache'
import { courseToken } from '@/lib/course-access'
import { directPortalEnabled } from '@/lib/direct-portal'
import { classSignupPath } from '@/lib/course-class-signup'
import { noticeOwner } from './notice-data'

export type ClassQrState = { url?: string; image?: string; message?: string; token?:string; registrationOpen?:boolean; temporary?:boolean; starts?:string; ends?:string; ready?:boolean }

export async function manageClassQr(classId:string, previous:ClassQrState, form:FormData):Promise<ClassQrState>{
  try {
    const { teacher, classes, db } = await noticeOwner()
    if (!directPortalEnabled || !classes.some(row=>row.id===classId)) return {message:'담당 반을 확인해 주세요.'}
    const mode=form.get('mode')
    if(mode==='save'||mode==='rotate'){
      const rotate=mode==='rotate'
      if(rotate&&(!previous.token||form.get('confirmed')!=='yes'))return {message:'재발급을 다시 확인해 주세요.'}
      const starts=String(form.get('starts')||''), ends=String(form.get('ends')||'')
      if((starts||ends)&&(!starts||!ends||starts>=ends))return {...previous,message:'시작·종료 시간을 순서대로 모두 입력하거나 둘 다 비워 주세요.'}
      const {error}=await db.rpc('save_fixed_qr',{
        p_teacher:teacher,p_class:classId,p_expected:previous.token??null,
        p_token:rotate||!previous.token?courseToken():null,p_rotate:rotate,
        p_open:form.get('registration')==='on',p_starts:starts||null,p_ends:ends||null,
      })
      if(error)throw error
      revalidatePath('/dashboard/'+classId)
    }
    const {data,error}=await db.from('course_class_qr').select('*').eq('class_id',classId)
      .gt('expires_at',new Date().toISOString()).maybeSingle()
    if(error)throw error
    if(!data)return {ready:true}
    const migrated=typeof data.registration_open==='boolean'
    const url='https://student.chujihye.com'+classSignupPath+'?qr='+data.token
    return {ready:migrated,url,image:await QRCode.toDataURL(url,{width:900,margin:4}),token:data.token,
      registrationOpen:migrated&&data.registration_open,temporary:data.expires_at!=='infinity',
      starts:data.starts?.slice(0,5),ends:data.ends?.slice(0,5),message:!migrated?'신규 가입과 설정 변경은 서버 업데이트 후 이용할 수 있어요.':mode==='load'?'':'저장했어요.'}
  }catch{return {message:'QR을 확인하지 못했어요. 창을 다시 열어 주세요.'}}
}
