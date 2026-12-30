import {awaitingApplication,compatibleVersion,liveVersion} from '@/lib/talk-application'
import {appliedTemplate,isOperational,type DraftMap} from '@/lib/operational-talk'
import {createHash} from 'node:crypto'
import {channelKeys,dispatchKey,type DispatchMap} from '@/lib/notice-dashboard'
import {directPortalEnabled} from '@/lib/direct-portal'
import type {Reviews} from '@/lib/talk-review'
import {koreanKakaoMobile} from '@/lib/course-kakao-phone'
import {signupAccount,signupReceipts} from '@/lib/signup-history'
import {lessonDispatchEnabled} from '@/lib/course-retry-delivery'
import {noticeOwner} from './notice-data'
import {NoticeCenter} from './notice-center'
import {blockedNotice,defaults,type Held} from '@/lib/notice-center'

export async function NoticePage({requested,showHistory,until}:{requested?:string;showHistory?:boolean;until?:string}){
  const {db,classes,teacher}=await noticeOwner()
  const classId=classes.find(c=>c.id===requested)?.id??'all'
  const ids=classes.filter(c=>classId==='all'||classId===c.id).map(c=>c.id)
  const cutoff=until&&/^\d{4}-\d{2}-\d{2}$/.test(until)&&Number.isFinite(Date.parse(until))?until+'T23:59:59.999999+09:00':null
  const holds=db.from('course_notice_hold').select('id,class_id,student_id,kind,event_key,detail,created_at,blocked_reason').in('class_id',ids).order('created_at',{ascending:false}).limit(300)
  const arrivals=db.from('attendance_delivery').select('attendance_id,revision,recipient,state,created_at,attendance!inner(class_id,student_id)').in('attendance.class_id',ids).order('created_at',{ascending:false}).limit(300)
  const online=db.from('course_online_notice').select('student_id,test_id,status,updated_at,course_online_vocab!inner(vocab_test!inner(title,week!inner(class_id)))').in('course_online_vocab.vocab_test.week.class_id',ids).order('updated_at',{ascending:false}).limit(300)
  const sms=db.from('message_log')
    .select('id,student_id,week_id,sent_at,status,message_type,student!inner(teacher_id),'+(classId==='all'?'week(class_id)':'week!inner(class_id)'))
    .eq('student.teacher_id',teacher).order('sent_at',{ascending:false}).limit(300)
  if(classId!=='all')sms.eq('week.class_id',classId)
  if(cutoff){
    sms.lte('sent_at',cutoff)
    holds.lte('created_at',cutoff)
    arrivals.lte('created_at',cutoff)
    online.lte('updated_at',cutoff)
  }
  const [students,settings,logs,weeks,texts,arrivalRows,onlineRows]=await Promise.all([
    db.from('student').select('id,name,phone,mother_phone,father_phone').eq('teacher_id',teacher),
    db.from('course_notice_settings').select('scope,config').eq('teacher_id',teacher).not('scope','like','asset:%'),
    ids.length?holds:{data:[],error:null},
    ids.length?db.from('week').select('id,class_id').in('class_id',ids):{data:[],error:null},
    sms.returns<{id:string;student_id:string;sent_at:string;status:string;message_type:string|null;week:{class_id:string}|null}[]>(),
    ids.length?arrivals:{data:[],error:null},
    ids.length?online:{data:[],error:null},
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
  for(const row of arrivalRows.data??[]){
    const a=row.attendance as unknown as {student_id:string;class_id:string}
    if(!a||!ids.includes(a.class_id))continue
    const person=people.get(a.student_id)
    const match=(value:unknown)=>{
      const phone=koreanKakaoMobile(value)
      return phone&&createHash('sha256').update(row.attendance_id+':'+phone).digest('hex')===row.recipient
    }
    const detail=match(person?.mother_phone)?'어머니':match(person?.father_phone)?'아버지':'보호자'
    const group='arrival:'+row.attendance_id+':'+row.revision
    history.push({id:group+':'+history.length,group,studentId:a.student_id,classId:a.class_id,name:name(a.student_id),
      kind:row.revision?'correction':'arrival',detail,status:row.state,date:row.created_at})
  }
  for(const row of onlineRows.data??[]){
    const test=(row.course_online_vocab as unknown as {vocab_test:{title:string;week:{class_id:string}}})?.vocab_test
    if(!test?.week||!ids.includes(test.week.class_id))continue
    if(row.status==='skipped'&&logs.data.some(l=>l.student_id===row.student_id&&l.event_key==='online:'+row.test_id+':0:student'))continue
    history.push({id:'online:'+row.test_id+':'+row.student_id,studentId:row.student_id,classId:test.week.class_id,
      name:name(row.student_id),kind:'online',detail:test.title,date:row.updated_at,status:row.status})
  }
  for(const row of texts.data??[]){
    const detail=row.message_type==='mock_exam_report'?'모의고사 리포트':row.message_type==='report_card'?'성적표':'일반·클리닉 문자'
    const group=classes.find(g=>g.id===row.week?.class_id)
    if(classId!=='all'&&group?.id!==classId)continue
    history.push({classId:group?.id??'',studentId:row.student_id,id:'sms:'+row.id,name:name(row.student_id),kind:'sms',detail,date:row.sent_at,status:row.status||'문자 발송 기록'})
  }
  for(let i=0;i<weeks.data.length;i+=100){
    const batch=weeks.data.slice(i,i+100)
    const tests=await db.from('vocab_test').select('id,week_id').in('week_id',batch.map(w=>w.id))
    if(tests.error)throw tests.error
    for(let j=0;j<tests.data.length;j+=100){
      const group=tests.data.slice(j,j+100)
      const query=db.from('course_vocab_retry_notice').select('student_id,delivery_status,created_at,test_id,round_number').in('test_id',group.map(t=>t.id)).not('delivery_status','in','(preview,pending)').order('created_at',{ascending:false}).limit(300)
      if(cutoff)query.lte('created_at',cutoff)
      const records=await query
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
  const reviews:Reviews=Object.fromEntries(settings.data.filter(r=>r.scope.startsWith('review:')).map(r=>[r.scope.slice(7),r.config]))
  const drafts:DraftMap=Object.fromEntries(settings.data.filter(r=>r.scope.startsWith('draft:')).map(r=>[r.scope.slice(6),r.config]))
  const canRead=teacher===process.env.COURSE_REVIEW_TEACHER_ID
  const reviewEnabled=process.env.COURSE_ALIMTALK_REVIEW_RELEASE==='approved'&&canRead
  const env=process.env
  const connected=!!(env.SOLAPI_API_KEY&&env.SOLAPI_API_SECRET&&env.SOLAPI_KAKAO_PF_ID)
  const dispatch:DispatchMap={}
  for(const key of channelKeys){
    const paused=settings.data.find(r=>r.scope===dispatchKey(key))?.config?.paused===true
    const legacy=key==='online'?env.SOLAPI_ONLINE_VOCAB_TEMPLATE_ID:key==='attendance'?env.SOLAPI_ATTENDANCE_TEMPLATE_ID:key==='correction'?env.SOLAPI_ATTENDANCE_CORRECTION_TEMPLATE_ID:undefined
    const external=isOperational(key)?appliedTemplate(key,reviews[key],env.SOLAPI_KAKAO_PF_ID,legacy):undefined
    let unavailable:string|undefined
    if(!canRead||!connected)unavailable='채널 연결 필요'
    else if(env.VERCEL_ENV!=='production')unavailable='운영 전용'
    else if(key==='attendance'||key==='correction'||key==='online'){
      if(!external)unavailable='템플릿 연결 필요'
      else if(key==='online'?env.ONLINE_VOCAB_RELEASE!=='approved'||env.COURSE_ALIMTALK_RELEASE!=='approved':
        env.COURSE_ATTENDANCE_RELEASE!=='approved'||!lessonDispatchEnabled())unavailable='운영 승인 필요'
    }else{
      const signup=key==='invite'||key==='guardian'
      const v=liveVersion(key,reviews[key])
      if(!v)unavailable=awaitingApplication(key,reviews[key])?'승인본 확인 중':'검수 확인 필요'
      else if(!compatibleVersion(key,v,env.SOLAPI_KAKAO_PF_ID))unavailable='템플릿 확인 필요'
      else if(signup?!directPortalEnabled||env.COURSE_SIGNUP_ALIMTALK_RELEASE!=='approved':!lessonDispatchEnabled())unavailable='운영 승인 필요'
    }
    dispatch[key]={paused,unavailable,configured:isOperational(key)?!!external:!!liveVersion(key,reviews[key])}
  }
  return <NoticeCenter drafts={drafts} dispatch={dispatch} until={cutoff?until:undefined} fallback={env.COURSE_ATTENDANCE_SMS_RELEASE==='approved'&&!!env.SOLAPI_SENDER}
    incomplete={!!arrivalRows.error||!!onlineRows.error} lessonsEnabled={canRead&&lessonDispatchEnabled()} showHistory={showHistory} reviews={reviews} canRead={canRead} reviewEnabled={reviewEnabled} smsError={!!texts.error} classId={classId} classes={classes} overrides={overrides}
    reportStudents={students.data.map(s=>({id:s.id,name:s.name})).sort((a,b)=>a.name.localeCompare(b.name,'ko'))} base={base} history={history.slice(0,300)}
    connected={connected}/>
}
