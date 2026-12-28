import {signupAccount,signupReceipts} from '@/lib/signup-history'
import {lessonDispatchEnabled} from '@/lib/course-retry-delivery'
import {noticeOwner} from './notice-data'
import {NoticeCenter} from './notice-center'
import {blockedNotice,defaults,type Held} from '@/lib/notice-center'

export async function NoticePage({requested,showHistory}:{requested?:string;showHistory?:boolean}){
  const {db,classes,teacher}=await noticeOwner()
  const classId=classes.find(c=>c.id===requested)?.id??'all'
  const ids=classes.filter(c=>classId==='all'||classId===c.id).map(c=>c.id)
  const sms=db.from('message_log')
    .select('id,student_id,week_id,sent_at,message_type,student!inner(teacher_id),'+(classId==='all'?'week(class_id)':'week!inner(class_id)'))
    .eq('student.teacher_id',teacher).order('sent_at',{ascending:false}).limit(300)
  if(classId!=='all')sms.eq('week.class_id',classId)
  const [students,settings,logs,weeks,texts]=await Promise.all([
    db.from('student').select('id,name,phone,mother_phone,father_phone').eq('teacher_id',teacher),
    db.from('course_notice_settings').select('scope,config').eq('teacher_id',teacher).not('scope','like','asset:%'),
    ids.length?db.from('course_notice_hold').select('id,class_id,student_id,kind,event_key,detail,created_at,blocked_reason').in('class_id',ids).order('created_at',{ascending:false}).limit(300):{data:[],error:null},
    ids.length?db.from('week').select('id,class_id').in('class_id',ids):{data:[],error:null},
    sms.returns<{id:string;student_id:string;sent_at:string;message_type:string|null;week:{class_id:string}|null}[]>(),
  ])
  if(students.error||settings.error||logs.error||weeks.error)throw students.error||settings.error||logs.error||weeks.error
  const base=settings.data.find(r=>r.scope==='all')?.config??defaults()
  const overrides=Object.fromEntries(settings.data.filter(r=>classes.some(c=>c.id===r.scope)).map(r=>[r.scope,r.config]))
  const name=(id:string)=>students.data.find(s=>s.id===id)?.name??'이전 수강생'
  // The hold and the delivery row describe one event. Match the trigger's exact test and round key.
  const vocabHolds=new Map<string,Held>()
  const homeworkIds=logs.data.filter(r=>['homework','check','again'].includes(r.kind)).map(r=>r.event_key)
  const mockIds=[...new Set(logs.data.filter(r=>r.kind==='mock').map(r=>String(r.event_key).split(':')[0]))]
  const [homework,attempts]=await Promise.all([
    homeworkIds.length?db.from('course_homework_notice').select('id,status').in('id',homeworkIds):{data:[],error:null},
    mockIds.length?db.from('course_attempt').select('exam_id,student_id,retry_count,retry_notice').in('exam_id',mockIds).not('retry_notice','is',null):{data:[],error:null},
  ])
  if(homework.error||attempts.error)throw homework.error||attempts.error
  const homeworkStatus=new Map<string,string>(homework.data.map(n=>[n.id,n.status] as const))
  const mockStatus=new Map<string,string|null>(attempts.data.map(n=>[[n.student_id,n.exam_id,n.retry_count].join(':'),n.retry_notice] as const))
  const people=new Map(students.data.map(s=>[s.id,s] as const))
  const invites=logs.data.filter(r=>r.kind==='invite'&&r.event_key.startsWith('signup-v1:')&&people.has(r.student_id))
  const signupIds=[...new Set(invites.map(r=>r.student_id))]
  const [receipts,accounts]=await Promise.all([
    signupReceipts(invites,teacher),
    Promise.all(Array.from({length:Math.ceil(signupIds.length/80)},async(_,i)=>{
      const batch=signupIds.slice(i*80,i*80+80)
      const [members,contacts]=await Promise.all([
        db.from('course_membership').select('student_id,kakao_id').in('student_id',batch),
        db.from('course_contact_link').select('student_id,relation,roster_phone,kakao_id').in('student_id',batch),
      ])
      if(members.error||contacts.error)return
      return {members:members.data,contacts:contacts.data}
    })),
  ])
  const history:Held[]=logs.data.map(r=>{
    const entry:Held={classId:r.class_id,id:r.id,name:name(r.student_id),kind:r.kind,detail:r.detail,date:r.created_at,status:'승인 대기'}
    if(r.kind==='invite'&&r.event_key.startsWith('signup-v1:')){
      const result=receipts.get(r)
      entry.status=result?.status??'unknown'
      entry.reason=result?.reason
      entry.detail=r.detail.split('|')[1]?.split(' · ').slice(0,2).join(' · ')??'가입 안내'
      entry.account=signupAccount(r,people.get(r.student_id),accounts[Math.floor(signupIds.indexOf(r.student_id)/80)])
      entry.studentId=r.student_id
    }
    const status=['homework','check','again'].includes(r.kind)?homeworkStatus.get(r.event_key)
      :r.kind==='mock'?mockStatus.get(r.student_id+':'+r.event_key):null
    if(status&&status!=='pending'){
      entry.status=status
      entry.studentId=r.student_id
    }
    if(r.blocked_reason){
      entry.status='blocked'
      entry.reason=blockedNotice[r.blocked_reason]??'미발송 · 대상 확인 필요'
      entry.studentId=r.student_id
    }
    if(r.kind==='vocab')vocabHolds.set([r.class_id,r.student_id,r.event_key].join(':'),entry)
    return entry
  }).filter(entry=>entry.kind!=='mock' || entry.status!=='승인 대기')
  for(const row of texts.data??[]){
    const detail=row.message_type==='mock_exam_report'?'모의고사 리포트':row.message_type==='report_card'?'성적표':'일반·클리닉 문자'
    const group=classes.find(g=>g.id===row.week?.class_id)
    if(classId!=='all'&&group?.id!==classId)continue
    history.push({classId:group?.id??'',id:'sms:'+row.id,name:name(row.student_id),kind:'sms',detail,date:row.sent_at,status:'문자 발송 기록'})
  }
  for(let i=0;i<weeks.data.length;i+=100){
    const batch=weeks.data.slice(i,i+100)
    const tests=await db.from('vocab_test').select('id,week_id').in('week_id',batch.map(w=>w.id))
    if(tests.error)throw tests.error
    for(let j=0;j<tests.data.length;j+=100){
      const group=tests.data.slice(j,j+100)
      const records=await db.from('course_vocab_retry_notice').select('student_id,delivery_status,created_at,test_id,round_number').in('test_id',group.map(t=>t.id)).not('delivery_status','in','(preview,pending)').order('created_at',{ascending:false}).limit(300)
      if(records.error)throw records.error
      for(const r of records.data){
        const week=group.find(t=>t.id===r.test_id)?.week_id
        const source=batch.find(w=>w.id===week)
        if(!source)continue
        const held=vocabHolds.get([source.class_id,r.student_id,r.test_id,r.round_number].join(':'))
        if(held){
          if(held.status!=='blocked')held.status=r.delivery_status
          held.studentId=r.student_id
        }else{
          history.push({studentId:r.student_id,classId:source.class_id,id:r.student_id+r.test_id,name:name(r.student_id),kind:'vocab',detail:'기존 단어 재시험',date:r.created_at,status:r.delivery_status})
        }
      }
    }
  }
  history.sort((a,b)=>Date.parse(b.date)-Date.parse(a.date))
  const reviews=Object.fromEntries(settings.data.filter(r=>r.scope.startsWith('review:')).map(r=>[r.scope.slice(7),r.config]))
  const canRead=teacher===process.env.COURSE_REVIEW_TEACHER_ID
  const reviewEnabled=process.env.COURSE_ALIMTALK_REVIEW_RELEASE==='approved'&&canRead
  return <NoticeCenter lessonsEnabled={canRead&&lessonDispatchEnabled()} showHistory={showHistory} reviews={reviews} canRead={canRead} reviewEnabled={reviewEnabled} smsError={!!texts.error} classId={classId} classes={classes} overrides={overrides}
    reportStudents={students.data.map(s=>({id:s.id,name:s.name})).sort((a,b)=>a.name.localeCompare(b.name,'ko'))} base={base} history={history.slice(0,300)}
    connected={!!(process.env.SOLAPI_API_KEY&&process.env.SOLAPI_API_SECRET&&process.env.SOLAPI_KAKAO_PF_ID)}/>
}
