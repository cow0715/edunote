import { getAuth, getTeacherId, err, ok } from '@/lib/api'
import { sendMessages, type SendTarget } from '@/lib/solapi'
import { koreanKakaoMobile } from '@/lib/course-kakao-phone'
import {createServiceClient} from '@/lib/supabase/service'

export async function POST(request:Request){
  const {supabase,user}=await getAuth()
  if(!user)return err('인증 필요',401)
  const teacher=await getTeacherId(supabase,user.id)
  if(!teacher)return err('강사 권한이 필요해요.',403)
  const {targets,weekId,scheduledDate,clinic}=await request.json() as {
    targets:SendTarget[];weekId?:string;scheduledDate?:string;clinic?:boolean
  }
  if(!Array.isArray(targets)||!targets.length||targets.length>1000||
    targets.some(t=>!t||typeof t.studentId!=='string'||typeof t.phone!=='string'||typeof t.message!=='string'||!t.message.trim()))return err('발송 대상과 내용을 확인해 주세요.')
  if(scheduledDate!=null&&(typeof scheduledDate!=='string'||!(Date.parse(scheduledDate)>Date.now())))return err('예약 시각을 확인해 주세요.')
  const ids=[...new Set(targets.map(t=>t.studentId))]
  const roster=await supabase.from('student').select('id,name,phone,mother_phone,father_phone').eq('teacher_id',teacher).in('id',ids)
  if(roster.error||roster.data.length!==ids.length)return err('담당 학생을 확인해 주세요.',403)
  if(weekId){
    const week=await supabase.from('week').select('class_id,class!inner(teacher_id,archived_at)').eq('id',weekId).eq('class.teacher_id',teacher).is('class.archived_at',null).maybeSingle()
    if(!week.data)return err('수업을 확인해 주세요.',403)
    const members=await supabase.from('class_student').select('student_id').eq('class_id',week.data.class_id).in('student_id',ids).is('left_at',null).lte('joined_at',new Date().toISOString())
    if(!members.data||new Set(members.data.map(r=>r.student_id)).size!==ids.length)return err('수강 상태를 확인해 주세요.',409)
  }
  const seen=new Set<string>()
  const verified:SendTarget[]=[]
  for(const t of targets){
    const s=roster.data.find(row=>row.id===t.studentId)
    const phone=koreanKakaoMobile(t.phone)
    const current=t.recipientLabel==='학생'?s?.phone:t.recipientLabel==='어머니'?s?.mother_phone:t.recipientLabel==='아버지'?s?.father_phone:null
    if(!s||!phone||koreanKakaoMobile(current??null)!==phone)return err('연락처가 바뀌었어요. 명단을 다시 확인해 주세요.',409)
    const key=JSON.stringify([phone,t.message])
    if(seen.has(key))return err('중복된 수신 번호와 문구가 있어요. 한 번만 선택해 주세요.',409)
    seen.add(key)
    verified.push({studentId:s.id,studentName:s.name,recipientLabel:t.recipientLabel,phone,message:t.message,scheduledDate:scheduledDate||undefined})
  }
  const db=createServiceClient()
  const logs=verified.map(t=>({id:crypto.randomUUID(),student_id:t.studentId,week_id:weekId||null,
    recipient_label:t.recipientLabel,phone:t.phone,message:t.message,scheduled_at:scheduledDate??null,
    message_type:weekId?'weekly':clinic===true?'clinic':'broadcast',status:'unknown'}))
  const saved=await db.from('message_log').insert(logs)
  if(saved.error)return err('발송 이력을 준비하지 못해 전송하지 않았어요.',503)
  const results=await sendMessages(verified)
  const changes=await db.from('message_log').upsert(logs.map((row,i)=>({...row,
    status:results[i].success?(scheduledDate?'scheduled':'sent'):'failed',
    provider_message_id:results[i].providerId??null,error_message:results[i].success?null:'문자 요청 실패 · 업체 결과 확인 필요'})))
  if(changes.error)return err('이미 요청했어요. 다시 보내지 말고 업체 결과를 확인하세요.',503)
  return ok(results)
}
