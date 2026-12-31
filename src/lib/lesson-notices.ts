import {policy,permits} from './notification-policy'
import 'server-only'
import {createServiceClient} from './supabase/service'
import {classSignupDelivery} from './course-signup-alimtalk'
import {lessonDispatchEnabled,solapiDeliveryStatus,submitCourseAlimtalk} from './course-retry-delivery'
import {deliveryVersion,additional} from './talk-application'
import {deliverOnce} from './signup-dispatch'
import {pendingRetry,reminderDeadline,templateFields} from './lesson-policy'
import {retryValues} from './retry-settings'
import {allowedCourseRecipient} from './course-delivery-guard'
import {events} from './notice-center'

type Job={created_at:string;id:string;source:string;kind:typeof additional[number]|'guardian';class_id:string;student_id:string;event_key:string}
type Target={role_name:'student'|'mother'|'father';phone:string;student_name:string}
type DB=ReturnType<typeof createServiceClient>

async function eventValues(db:DB,j:Job,teacher:string,hour:number,days:number):Promise<Record<string,string>|null>{
  const {class_id,student_id,source,kind}=j
  if(kind==='absent'){
    const {data}=await db.from('attendance').select('date').match({id:source,class_id,student_id,status:'absent',qr_review:false}).maybeSingle()
    return data?{수업일:data.date}:null
  }
  if(kind==='again'){
    const {data}=await db.from('course_homework_notice').select('items,revision,course_homework_sheet!inner(student_id,revision)').match({id:source,stage:2}).maybeSingle()
    const sheet=data?.course_homework_sheet as unknown as {student_id:string;revision:number}
    return sheet?.student_id===student_id&&sheet.revision===data?.revision?{미완료항목:data.items.join(', ')}:null
  }
  if(kind==='overdue'){
    const {data}=await db.from('course_vocab_check').select('online_rounds,marked_items').match({test_id:source,student_id}).maybeSingle()
    if(!data||!pendingRetry(data.online_rounds??[],data.marked_items??[]))return null
    const {data:test}=await db.from('vocab_test').select('title,week_id').match({id:source,is_active:true}).maybeSingle()
    if(!test)return null
    const {data:week}=await db.from('week').select('start_date').match({id:test.week_id,class_id}).maybeSingle()
    const scope='retry:vocab:'+test.week_id
    const {data:settings}=await db.from('course_notice_settings').select('scope,config').eq('teacher_id',teacher).in('scope',[scope,class_id,'all'])
    if(!week?.start_date||!settings)return null
    const config=(name:string)=>settings.find(row=>row.scope===name)?.config
    const due=reminderDeadline(week.start_date,(config(class_id)??config('all'))?.rules?.vocab??{},config(scope)?.deadline,new Date(),hour,days)
    return due?{시험명:test.title,마감:retryValues('',0,'',0,due).마감}:null
  }
  let id=source
  if(kind==='material'||kind==='makeup'){
    const {data}=await db.from('course_activity').select('student_id,week_id,url').match({id:source,kind}).maybeSingle()
    if(!data||(data.student_id&&data.student_id!==student_id)||(kind==='makeup'&&(!data.url||!data.student_id)))return null
    id=data.week_id
  }
  const {data}=await db.from('week').select('week_number,start_date').match({id,class_id}).maybeSingle()
  return data?{주차:String(data.week_number),수업일:data.start_date}:null
}

async function processJob(db:DB,j:Job,teacher:string){
  const {kind,student_id,class_id}=j
  const {data,error}=await db.rpc('lesson_notice_targets',{p_job:j.id,p_teacher:teacher})
  if(error)throw error
  const scope='dispatch:'+kind
  const saved=await db.from('course_notice_settings').select('config,updated_at').eq('teacher_id',teacher).eq('scope',scope).maybeSingle()
  if(saved.error)throw saved.error
  const rule=policy(kind,saved.data?.config)
  if(rule.paused||saved.data&&Date.parse(saved.data.updated_at)>Date.parse(j.created_at))return 'paused'
  const targets=(data as Target[]).filter(t=>permits(rule,t.role_name))
  if(kind==='guardian'){
    for(const t of targets)if(t.role_name!=='student')
      await classSignupDelivery(student_id,class_id,[t.role_name],{expectedPhone:t.phone})
    return targets.length?'processed':'skipped'
  }
  if(!additional.includes(kind))return 'skipped'
  const {SOLAPI_API_KEY:key,SOLAPI_API_SECRET:secret,SOLAPI_KAKAO_PF_ID:pfId}=process.env
  const {data:settings,error:failed}=await db.from('course_notice_settings').select('scope,config').eq('teacher_id',teacher)
    .in('scope',['review:'+kind,'dispatch:'+kind])
  if(failed)throw failed
  const version=deliveryVersion(kind,settings.find(r=>r.scope==='review:'+kind)?.config,pfId)
  const paused=settings.some(r=>r.config?.paused&&(r.scope==='dispatch:'+kind))
  const values=await eventValues(db,j,teacher,rule.hour,rule.days)
  if(!values)return 'superseded'
  const holds=()=>db.from('course_notice_hold')
  const rows=targets.length?targets:[null]
  for(const [index,t] of rows.entries()){
    const detail=events[kind][0]+' · '+(t?.role_name==='mother'?'어머니':t?.role_name==='father'?'아버지':t?'학생':'수신 대상 없음')
    const existing=index===0&&(kind==='absent'||kind==='makeup')
    const match={student_id,class_id,kind,event_key:existing?j.source:'lesson:'+j.id+':'+(t?.role_name??'none')}
    const fields=version&&t?templateFields(version.copy.content,{...values,학생명:t.student_name}):undefined
    const status=!t||!allowedCourseRecipient(t.phone)?'skipped':paused?'paused':!key||!secret||!pfId||!version?.id||!fields?'no_config':null
    if(status||!t||!key||!secret||!pfId||!version?.id||!fields){
      const saved=await holds().upsert({...match,detail,lesson_status:status??'no_config'},{onConflict:'class_id,student_id,kind,event_key'})
      if(saved.error)throw saved.error
      continue
    }
    const templateId=version.id
    await deliverOnce(async()=>{
      const saved=await holds().upsert({...match,detail,lesson_status:'unknown'},{onConflict:'class_id,student_id,kind,event_key'})
      if(saved.error&&saved.error.code!=='23505')throw saved.error
      return !saved.error
    },()=>submitCourseAlimtalk({key,secret,pfId,templateId},t.phone,{...fields,'#{이동경로}':t.role_name==='student'?'course':'login'}),
    solapiDeliveryStatus,async(lesson_status,lesson_message_id)=>{
      const saved=await holds().update({lesson_status,lesson_message_id}).match(match)
      if(saved.error)throw saved.error
    })
  }
  return 'processed'
}

export async function runLessonNotices(member?:string){
  const teacher=process.env.COURSE_REVIEW_TEACHER_ID
  if(!teacher||process.env.VERCEL_ENV!=='production'||process.env.NODE_ENV!=='production')return
  const db=createServiceClient()
  if(!member){
    const schedule=await db.rpc('schedule_lesson_notices',{p_teacher:teacher,
      p_absence:process.env.COURSE_AUTO_ABSENCE_RELEASE==='approved'&&lessonDispatchEnabled()&&process.env.COURSE_ATTENDANCE_RELEASE==='approved'})
    if(schedule.error)throw schedule.error
  }
  const {data,error}=await db.rpc('claim_lesson_notices',{p_teacher:teacher,p_member:member??null})
  if(member&&error?.code==='PGRST202')return // Queue migration pending
  if(error)throw error
  const jobs=data as Job[]
  let failures=0
  for(let i=0;i<jobs.length;i+=6){
    await Promise.all(jobs.slice(i,i+6).map(async j=>{
      try{
        const outcome=j.kind==='guardian'||lessonDispatchEnabled()?await processJob(db,j,teacher):'disabled'
        const saved=await db.from('lesson_notice_job').update({outcome}).eq('id',j.id)
        if(saved.error)throw saved.error
      }catch{failures++}
    }))
  }
  if(failures)throw Error('수업 알림 처리 결과 확인 필요')
  return jobs.length
}
