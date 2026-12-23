'use server'

import { randomBytes, randomUUID } from 'node:crypto'
import { revalidatePath } from 'next/cache'
import { staffClasses } from '@/lib/course-access'
import { createServiceClient } from '@/lib/supabase/service'

export async function loadAssistantDirectory(){
  const {ownerId,classes}=await staffClasses()
  if(!ownerId)throw Error('강사 권한이 필요합니다.')
  const {data,error}=await createServiceClient().from('assistant_account')
    .select('auth_id,name,email,class_ids,revision').eq('teacher_id',ownerId).order('name')
  if(error)throw Error('조교 명단을 불러올 수 없습니다.')
  return {classes,rows:data as {auth_id:string;name:string;email:string;class_ids:string[];revision:string}[]}
}

type Result={ok:boolean;message:string;password?:string}
const fail=(message:string):Result=>({ok:false,message})
export async function manageAssistant(_:Result,form:FormData):Promise<Result>{
  const {ownerId,classes}=await staffClasses()
  const ids=[...new Set(form.getAll('classId').map(String))]
  if(!ownerId||ids.some(id=>!classes.some(c=>c.id===id)))return fail('담당하는 반만 지정할 수 있어요.')
  const db=createServiceClient()
  const id=String(form.get('id')||'')
  if(id){
    const saved=await db.from('assistant_account').update({class_ids:ids,revision:randomUUID()})
      .eq('teacher_id',ownerId).eq('auth_id',id).eq('revision',String(form.get('revision'))).select('auth_id').single()
    if(saved.error||!saved.data)return fail('목록을 새로고침하고 다시 시도해 주세요.')
    revalidatePath('/assistants')
    return {ok:true,message:ids.length?'담당 반을 저장했어요.':'모든 반의 접근 권한을 해제했어요.'}
  }
  const name=String(form.get('name')||'').trim()
  const email=String(form.get('email')||'').trim().toLowerCase()
  if(!name||name.length>40||/[\r\n]/.test(name)||!/^\S+@[^\s@]+\.[^\s@]+$/.test(email)||email.length>254||!ids.length)
    return fail('이름과 이메일을 확인하고 담당 반을 선택해 주세요.')
  const password=randomBytes(18).toString('base64url')+'aA4!'
  const {data,error}=await db.auth.admin.createUser({email,password,email_confirm:true,app_metadata:{assistant:true}})
  if(error||!data.user)return fail('발급할 수 없는 이메일입니다. 기존 계정과 중복되는지 확인해 주세요.')
  const saved=await db.from('assistant_account').insert({teacher_id:ownerId,auth_id:data.user.id,name,email,class_ids:ids})
  if(saved.error){
    const rollback=await db.auth.admin.deleteUser(data.user.id)
    return fail(rollback.error?'담당 반 저장에 실패했습니다. 미배정 계정을 관리자에게 확인해 주세요.':'발급을 취소했어요. 담당 반을 다시 확인해 주세요.')
  }
  revalidatePath('/assistants')
  return {ok:true,message:email+' 계정을 발급했어요. 초기 비밀번호는 지금만 표시됩니다. 조교 본인에게 안전하게 전달해 주세요.',password}
}
