import 'server-only'
import {invitationRecipient} from '@/lib/invite-delivery'
import {getAuth,getTeacherId} from '@/lib/api'
import {createServiceClient} from '@/lib/supabase/service'
import {koreanKakaoMobile} from '@/lib/course-kakao-phone'
import {activeClassIds,guardianContacts,maskPhone,studentStatus,type Member} from '@/lib/notice-center'

export async function noticeOwner(){
  const {user,supabase}=await getAuth()
  const teacher=user&&await getTeacherId(supabase,user.id)
  if(!teacher)throw Error('승인된 강사만 사용할 수 있습니다.')
  const db=createServiceClient()
  const classes=await db.from('class').select('id,name').eq('teacher_id',teacher).is('archived_at',null).order('start_date',{ascending:false})
  if(classes.error)throw classes.error
  return {db,teacher,classes:classes.data}
}

export async function noticeRoster(owner:Awaited<ReturnType<typeof noticeOwner>>,classId:string,options?:{includeMembership:boolean}):Promise<Member[]>{
  const {db,teacher,classes}=owner
  if(classId!=='all'&&!classes.some(c=>c.id===classId))throw Error('담당 수업을 확인해 주세요.')
  const [roster,all]=await Promise.all([
    classes.length?db.from('class_student').select('student_id,class_id').in('class_id',classes.map(c=>c.id)).is('left_at',null).lte('joined_at',new Date().toISOString()):{data:[],error:null},
    db.from('student').select('id,name,phone,father_phone,mother_phone').eq('teacher_id',teacher).order('name'),
  ])
  if(roster.error||all.error)throw roster.error||all.error
  const ids=new Set(all.data.filter(s=>roster.data.some(r=>r.student_id===s.id&&(classId==='all'||r.class_id===classId))).map(s=>s.id))
  if(!ids.size)return []
  const studentIds=[...ids]
  async function accounts(batch:string[]){
    const [members,contacts]=await Promise.all([
      db.from('course_membership').select('id,student_id,kakao_id,kakao_phone,invite_expires').in('student_id',batch),
      db.from('course_contact_link').select('student_id,relation,roster_phone,kakao_phone,kakao_id').in('student_id',batch),
    ])
    if(members.error||contacts.error)throw members.error||contacts.error
    return {members:members.data,contacts:contacts.data}
  }
  const batches=await Promise.all(Array.from({length:Math.ceil(ids.size/100)},(_,i)=>accounts(studentIds.slice(i*100,i*100+100))))
  const links=batches.flatMap(b=>b.members)
  const proof=batches.flatMap(b=>b.contacts)
  const count=new Map<string,number>()
  for(const row of all.data){
    const phone=koreanKakaoMobile(row.phone)
    if(phone)count.set(phone,(count.get(phone)??0)+1)
  }
  return all.data.filter(r=>ids.has(r.id)).map(r=>{
    const m=links.find(t=>t.student_id===r.id)
    const duplicate=(count.get(koreanKakaoMobile(r.phone)??'')??0)>1
    const parents=[...new Set([invitationRecipient(r,'mother').phone,invitationRecipient(r,'father').phone].filter(Boolean))].map(maskPhone)
    const records=proof.filter(t=>t.student_id===r.id)
    const confirmed=records.some(t=>t.relation==='student'&&t.kakao_id===m?.kakao_id&&t.roster_phone===koreanKakaoMobile(r.phone)&&t.kakao_phone===m?.kakao_phone)
    const guardians=guardianContacts(r,records)
    return {classIds:activeClassIds(classes,roster.data,r.id),guardians,confirmed,id:r.id,name:r.name,linked:!!m?.kakao_id,phone:maskPhone(invitationRecipient(r,'student').phone),verified:maskPhone(m?.kakao_phone),parents,
      membership:options?.includeMembership && m ? {id:m.id,inviteExpires:m.invite_expires} : undefined,
      invited:!!m?.invite_expires&&Date.parse(m.invite_expires)>Date.now(),
      status:confirmed&&!duplicate?'연결 완료':studentStatus(r.phone,!!m?.kakao_id,m?.kakao_phone,duplicate)}
  })
}
