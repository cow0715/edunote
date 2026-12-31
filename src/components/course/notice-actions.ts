'use server'
import {policy,type AutoRule} from '@/lib/notification-policy'
import {channels,dispatchKey,type Channel} from '@/lib/notice-dashboard'
import {directPortalEnabled} from '@/lib/direct-portal'
import {signupTestPhone,sendSignupTest} from '@/lib/signup-delivery'
import {invitationRecipient} from '@/lib/invite-delivery'
import {youtubeLink} from '@/lib/talk-destinations'
import {revalidatePath} from 'next/cache'
import {noticeOwner,noticeRoster} from './notice-data'
import {inviteContacts,type InviteRole,validConfig,type Config} from '@/lib/notice-center'
import {courseToken,hashToken} from '@/lib/course-access'

export async function studentAccounts(){
  const owner=await noticeOwner()
  const [students,settings]=await Promise.all([noticeRoster(owner,'all',{includeMembership:true}),
    owner.db.from('course_notice_settings').select('config').eq('teacher_id',owner.teacher).eq('scope','all').maybeSingle()])
  if(settings.error)throw settings.error
  const config=settings.data?.config
  return {testEnabled:!!signupTestPhone(),students,classes:owner.classes,invitation:{student:config?.rules?.invite?.text,parent:config?.parentInvite}}
}

export async function saveNotice(scope:string,config:Config|null){
  const {db,teacher}=await noticeOwner()
  if(scope!=='all')throw Error('담당 수업을 확인해 주세요.')
  if(config!==null&&!validConfig(config))return false
  const result=config===null?await db.from('course_notice_settings').delete().match({teacher_id:teacher,scope})
    :await db.from('course_notice_settings').upsert({teacher_id:teacher,scope,config,updated_at:new Date().toISOString()})
  if(result.error)throw result.error
  revalidatePath('/notifications')
  return true
}

export async function issueStudentLink(classId:string,id:string){
  if(directPortalEnabled)throw Error('학생용 로그인 주소를 안내해 주세요.')
  const owner=await noticeOwner()
  const student=(await noticeRoster(owner,classId)).find(s=>s.id===id)
  if(!student?.classIds.length||student.status!=='미가입')throw Error('가입 대상 번호를 확인하세요.')
  const code=courseToken()
  const row={invite_hash:'phone:'+hashToken(code),invite_expires:new Date(Date.now()+86400000).toISOString()}
  const members=owner.db.from('course_membership')
  const existing=await members.select('id').eq('student_id',id).maybeSingle()
  if(existing.error)throw existing.error
  const saved=existing.data?await members.update(row).eq('id',existing.data.id).is('kakao_id',null).select('id').single()
    :await members.insert({...row,student_id:id})
  if(saved.error)throw saved.error
  revalidatePath('/students')
  return code
}

export async function guardianInvitePath(classId:string,id:string,role:InviteRole){
  if(directPortalEnabled)throw Error('학부모용 로그인 주소를 안내해 주세요.')
  const owner=await noticeOwner()
  const roster=await noticeRoster(owner,classId)
  if(!inviteContacts(roster,'parent').some(r=>r.id===id&&r.role===role))throw Error('보호자 정보를 확인하세요.')
  const {data,error}=await owner.db.from('student').select('share_token').eq('teacher_id',owner.teacher).eq('id',id).single()
  if(error||!data.share_token)throw Error('리포트 링크를 확인하세요.')
  return '/api/auth/course/login?role=parent&share='+encodeURIComponent(data.share_token)+'&guardian='+role
}

export async function planningRoster(){
  const owner=await noticeOwner()
  const members=await noticeRoster(owner,'all')
  return members.filter(m=>m.classIds.length).map(({id,name,classIds,phone,status,guardians,linked})=>({id,name,classIds,phone,status,guardians,linked}))
}

export async function videoExamples(classId:string){
  const {db,classes}=await noticeOwner()
  const available=classes.filter(row=>classId==='all'||row.id===classId)
  if(!available.length)return []
  const {data,error}=await db.from('course_activity')
    .select('id,title,url,week!inner(week_number,class_id)').eq('kind','makeup')
    .in('week.class_id',available.map(row=>row.id)).order('updated_at',{ascending:false}).limit(100)
  if(error)throw error
  return data.flatMap(row=>{
    const url=youtubeLink(row.url??'')
    const week=row.week as unknown as {week_number:number;class_id:string}
    const group=available.find(item=>item.id===week.class_id)
    return url&&group?[{id:String(row.id),label:group.name+' · '+week.week_number+'주차 · '+row.title,url}]:[]
  })
}

export async function testSignupText(classId:string,id:string,role:InviteRole) {
  const allowed=signupTestPhone()
  if (!allowed || !['student','mother','father'].includes(role)) return false
  const owner=await noticeOwner()
  const roster=await noticeRoster(owner,classId)
  if(!inviteContacts(roster,role==='student'?'student':'parent').some(r=>r.id===id&&r.role===role))return false
  const {data:row,error}=await owner.db.from('student').select('id,name,phone,mother_phone,father_phone')
    .eq('teacher_id',owner.teacher).eq('id',id).single()
  if(error||!row||invitationRecipient(row,role).phone!==allowed)return false
  const {invitation}=await studentAccounts()
  const origin=role==='student'?process.env.COURSE_REVIEW_STUDENT_ORIGIN:process.env.COURSE_REVIEW_PARENT_ORIGIN
  if(!origin||!/^https:\/\/[a-zA-Z0-9.-]+$/.test(origin))return false
  const path=role==='student'?'join?invite='+encodeURIComponent(await issueStudentLink(classId,id)):
    (await guardianInvitePath(classId,id,role)).replace('/api/auth/course/login?','join?')
  return sendSignupTest(row,role,(role==='student'?invitation.student:invitation.parent)||'',path)
}

export async function saveAutoRule(key:Channel,input:AutoRule){
  const {db,teacher}=await noticeOwner()
  if(teacher!==process.env.COURSE_REVIEW_TEACHER_ID||!Object.hasOwn(channels,key)||!input)throw Error('권한을 확인하세요.')
  const config=policy(key,input)
  if((Object.keys(config) as (keyof AutoRule)[]).some(k=>config[k]!==input[k]))throw Error('지원하지 않는 발송 조건이에요.')
  const {error}=await db.from('course_notice_settings').upsert({teacher_id:teacher,scope:dispatchKey(key),
    config,updated_at:new Date().toISOString()})
  if(error)throw error
  revalidatePath('/notifications')
}
