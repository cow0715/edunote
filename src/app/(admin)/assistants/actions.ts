'use server'

import { randomUUID } from 'node:crypto'
import { revalidatePath } from 'next/cache'
import { staffClasses, courseToken, hashToken } from '@/lib/course-access'
import { koreanKakaoMobile } from '@/lib/course-kakao-phone'
import { createServiceClient } from '@/lib/supabase/service'
import { solapiDeliveryStatus, submitCourseAlimtalk } from '@/lib/course-retry-delivery'
import { portalRole } from '@/lib/portal-host'

function config() {
  const { SOLAPI_API_KEY:key, SOLAPI_API_SECRET:secret, SOLAPI_KAKAO_PF_ID:pfId,
    SOLAPI_ASSISTANT_INVITE_TEMPLATE_ID:templateId, EDUNOTE_DOMAIN:domain } = process.env
  if (process.env.NODE_ENV !== 'production' || process.env.VERCEL_ENV && process.env.VERCEL_ENV !== 'production' ||
    process.env.COURSE_ASSISTANT_INVITE_RELEASE !== 'approved' || process.env.COURSE_ALIMTALK_RELEASE !== 'approved' || !domain || !portalRole('https://admin.'+domain) ||
    !key || !secret || !pfId || !templateId || !process.env.COURSE_KAKAO_REST_KEY) return null
  return {key,secret,pfId,templateId}
}

type Result = {ok:boolean; message:string}
const failure = (message:string):Result=>({ok:false,message})
const done = (message:string):Result=>{
  revalidatePath('/assistants')
  revalidatePath('/course/manage')
  return {ok:true,message}
}

export async function manageAssistant(_prev:Result, form:FormData):Promise<Result> {
  const field=(key:string)=>String(form.get(key)??'').trim()
  const ids=[...new Set(form.getAll('classId').map(value=>String(value).trim()))]
  const classId=ids[0]
  const {teacher,classes}=await staffClasses()
  const selected=classes.find(c=>c.id===classId)
  if (!teacher || !selected || ids.some(id=>!classes.some(c=>c.id===id))) return failure('담당하는 반만 관리할 수 있어요.')
  const op=field('op')
  if(op!=='create'&&ids.length!==1)return failure('한 번에 한 반씩 관리해 주세요.')
  const db=createServiceClient()
  const settings=config()
  const stale='목록이 변경됐어요. 새로고침 후 다시 확인해 주세요.'
  let name=field('name')
  let phone=koreanKakaoMobile(field('phone'))
  if(op==='create'&&field('source')){
    const original=await db.from('course_membership').select('assistant_name,assistant_phone')
      .eq('id',field('source')).eq('assistant_revision',field('sourceRevision'))
      .in('class_id',classes.map(c=>c.id)).maybeSingle()
    if(original.error||!original.data)return failure(stale)
    name=original.data.assistant_name??''
    phone=koreanKakaoMobile(original.data.assistant_phone)
  }
  let existingId=''
  if (op!=='create') {
    if (!['send','cancel','revoke','name'].includes(op)) return failure('요청을 확인해 주세요.')
    const {data:row,error}=await db.from('course_membership')
      .select('id,kakao_id,assistant_phone,assistant_name,assistant_sent_at')
      .eq('class_id',classId).eq('id',field('id')).eq('assistant_revision',field('revision')).maybeSingle()
    if (error || !row) return failure(stale)
    if(op==='name'){
      if(!row.kakao_id||row.assistant_phone||row.assistant_name)return failure(stale)
      if(!name||name.length>40||/[\r\n]/.test(name))return failure('이름을 40자 이내로 입력해 주세요.')
      const saved=await db.from('course_membership')
        .update({assistant_name:name,assistant_revision:randomUUID()})
        .in('class_id',classes.map(c=>c.id)).eq('kakao_id',row.kakao_id)
        .is('assistant_phone',null).is('assistant_name',null).select('id')
      if(saved.error||!saved.data?.length)return failure(stale)
      return done('조교 이름을 등록했어요.')
    }
    if (op==='cancel'||op==='revoke') {
      if ((op==='revoke')!==!!row.kakao_id) return failure(stale)
      const del=db.from('course_membership').delete().eq('class_id',classId)
        .eq('id',row.id).eq('assistant_revision',field('revision'))
      const removed=await (row.kakao_id?del.eq('kakao_id',row.kakao_id):del.is('kakao_id',null)).select('id').maybeSingle()
      if (removed.error || !removed.data) return failure(stale)
      return done(op==='cancel'?'초대를 취소했어요.':'이 반의 조교 권한을 해제했어요.')
    }
    if (!settings) return failure('알림톡 설정을 확인해 주세요.')
    if (row.kakao_id) return failure(stale)
    if (row.assistant_sent_at && Date.now()-Date.parse(row.assistant_sent_at)<60000)
      return failure('발송 요청 후 1분이 지나면 다시 보낼 수 있어요.')
    name=row.assistant_name??''
    phone=koreanKakaoMobile(row.assistant_phone)
    existingId=row.id
  }
  if (!phone || !name || name.length>40 || /[\r\n]/.test(name))
    return failure('이름과 휴대폰 번호를 확인해 주세요.')
  const revision=randomUUID()
  const sending=op==='send' && settings
  const token=courseToken()
  const values={
    assistant_name:name,assistant_phone:phone,assistant_revision:revision,
    assistant_sent_at:sending?new Date().toISOString():null,
    assistant_link_hash:sending?hashToken(token):null,
    assistant_delivery:sending?'sending':'draft',assistant_message_id:null,
    invite_expires:sending?new Date(Date.now()+86400000).toISOString():null,
  }
  const write=existingId
    ? db.from('course_membership').update(values).eq('id',existingId).eq('class_id',classId)
      .eq('assistant_revision',field('revision')).is('kakao_id',null)
    : db.from('course_membership').insert(ids.map(id=>({...values,class_id:id,assistant_revision:randomUUID()})))
  const saved=await write.select('id')
  if (saved.error?.code==='23505') return failure('이미 등록된 반이 포함돼 있어요. 중복된 반을 제외하고 다시 등록해 주세요.')
  if (saved.error || !saved.data?.length) return failure(saved.error?'초대를 저장하지 못했어요. 다시 시도해 주세요.':stale)
  if (!sending) return done(settings?'조교를 등록했어요. 명단에서 번호를 확인하고 초대를 보내 주세요.':'명단에 등록했어요. 알림톡은 발송하지 않았어요.')
  let status='unknown', messageId:string|null=null
  try {
    const reply=await submitCourseAlimtalk(sending,phone,{
      '#{조교명}':name,'#{반명}':selected.name,'#{이동경로}':'course/assistant-invite?link='+token,
    })
    if (reply.ok) {
      const receipt=await reply.json()
      status=solapiDeliveryStatus(receipt.statusCode)
      messageId=receipt.messageId??null
    } else if (reply.status>=400 && reply.status<500 && reply.status!==408) status='failed'
  } catch { /* A timeout may follow acceptance. Never automatically retry this message. */ }
  const updated=await db.from('course_membership').update({
    assistant_delivery:status,assistant_message_id:messageId,
    ...(status==='failed'?{assistant_link_hash:null,invite_expires:null}:{}),
  }).eq('id',saved.data[0].id).eq('assistant_revision',revision).select('id').maybeSingle()
  if (updated.error || !updated.data) return done('목록에서 연결 상태와 발송 내역을 확인해 주세요.')
  return done(status==='failed'?'발송에 실패했어요. 번호와 발송 설정을 확인해 주세요.':
    status==='unknown'?'접수 여부를 확인하지 못했어요. 재발송 전 SOLAPI 내역을 확인해 주세요.':
    status==='delivered'?'초대 알림톡을 전달했어요.':'초대 알림톡 발송을 접수했어요.')
}

type MemberRecord={
  id:string; class_id:string; kakao_id:string|null; assistant_phone?:string|null
  assistant_revision?:string; assistant_name?:string|null; assistant_delivery?:string|null
  assistant_joined_at?:string|null; assistant_sent_at?:string|null; invite_expires?:string|null
}

export async function loadAssistantDirectory(scope?:string) {
  const staff=await staffClasses()
  if(!staff.teacher)throw new Error('강사 계정으로 로그인해 주세요.')
  const classes=staff.classes.filter(c=>!scope||c.id===scope).map(c=>({id:String(c.id),name:String(c.name)}))
  if(scope&&!classes.length)throw new Error('담당 반을 확인해 주세요.')
  const db=createServiceClient()
  const ids=classes.map(c=>c.id)
  const rows: Array<{
    id:string; person:string; classId:string; revision:string; unnamed:boolean; name:string; phone:string; linked:boolean
    legacy:boolean; expired:boolean; delivery:string|null; joined:string|null; sent:string|null; expires:string|null
  }>=[]
  const ready=!!config()
  let readOnly=false
  if(!ids.length)return {classes,rows,ready,readOnly}
  const people=new Map<string,string>()
  // Return opaque grouping keys and masked numbers only, including for the legacy roster.
  for(let start=0;start<ids.length;start+=80){
    const batch=ids.slice(start,start+80)
    for(let offset=0;;offset+=500){
      const fields=readOnly?'id,class_id,kakao_id':'id,class_id,kakao_id,assistant_name,assistant_phone,assistant_revision,assistant_delivery,assistant_joined_at,assistant_sent_at,invite_expires'
      const {data,error}=await db.from('course_membership').select(fields)
        .in('class_id',batch).order('id').range(offset,offset+499).returns<MemberRecord[]>()
      if(error&&!readOnly&&['42703','PGRST204'].includes(error.code)){
        readOnly=true
        offset-=500
        continue
      }
      if(error)throw new Error('조교 명단 조회에 실패했어요.')
      for(const row of data??[]){
        const phone=row.assistant_phone
        const key=phone?'phone-'+phone:row.kakao_id?'account-'+row.kakao_id:'row-'+row.id
        if(!people.has(key))people.set(key,row.id)
        rows.push({
          id:row.id,person:people.get(key)!,classId:row.class_id,revision:row.assistant_revision??'',
          unnamed:!row.assistant_name,name:row.assistant_name||(row.kakao_id?'이름 미등록':'이전 초대'),
          phone:phone?'•••• '+phone.slice(-4):'번호 미등록', linked:!!row.kakao_id,legacy:!phone,
          expired:!!row.invite_expires&&Date.parse(row.invite_expires)<=Date.now(),
          delivery:row.assistant_delivery??null,joined:row.assistant_joined_at??null,
          sent:row.assistant_sent_at??null,expires:row.invite_expires??null,
        })
      }
      if(!data||data.length<500)break
    }
  }
  rows.sort((a,b)=>a.name.localeCompare(b.name,'ko'))
  return {classes,rows,ready,readOnly}
}
