'use server'

import {saveAttempt,saveActivity} from '@/lib/services/course-events'
import {correctKey} from '@/lib/services/learning-grade'
import {addExam} from '@/lib/services/course-roster'
import {editAttendance} from '@/lib/services/lesson-attendance'
import { allowed,readPolicy } from '@/lib/week-policy'
import { gradePaper } from './grade-paper'
import { assignHomework,saveHomework } from '@/lib/services/homework-save'
import { changeVocabQuiz, readQuiz } from './vocab-quiz'
import { scheduleAttendance } from '@/lib/attendance-delivery'
import { after } from 'next/server'
import { nextMockRound, pendingMock } from '@/lib/mock-retries'
import { dispatchAnswerNotice, dispatchHomeworkNotice } from '@/lib/course-retry-delivery'
import { cookies } from 'next/headers'
import { revalidatePath } from 'next/cache'
import { submittedProblem } from './questions/problem'
import { activeClasses, canStartExam, enrollmentStarts, hashToken, sessionCookie, staffClasses, studentAccount } from '@/lib/course-access'
import { gradeCourseAttempt, courseItemTag, parseCourseItems, validCourseAnswers, type CourseItem } from '@/lib/course-exam'
import { loadClassTags } from '@/lib/course-taxonomy-server'
import { createServiceClient } from '@/lib/supabase/service'

const field = (f:FormData,k:string) => String(f.get(k) ?? '').trim()
const required = (f:FormData,k:string,limit:number) => {
  const value=field(f,k)
  if (!value || value.length>limit) throw new Error('입력 내용을 확인해 주세요.')
  return value
}
function checked(error:{message:string}|null) {
  if (error) {
    if (transient(error)) throw error
    console.error('[course]',error.message);throw new Error('저장하지 못했습니다. 다시 확인해 주세요.')}
}
async function recordHomework(entry:Parameters<typeof saveHomework>[0]){
  const notice=await saveHomework(entry)
  if(notice) after(async()=>{
    try { await dispatchHomeworkNotice(notice,entry.student) }
    catch { console.error('[course] 숙제 알림 처리 실패') }
  })
  return entry.mode==='student'?'숙제 체크를 저장했어요.':'숙제 확인을 저장했습니다.'
}

async function mutate(f:FormData) {
  const op=field(f,'op')
  if(op==='respond'||op==='followup'||(op==='activity'&&field(f,'kind')==='homework'))
    throw new Error('개별 온라인 숙제는 더 이상 사용하지 않습니다.')
  const db=createServiceClient()
  if(op==='logout'){
    const jar=await cookies()
    const value=jar.get(sessionCookie)?.value
    if(value) checked((await db.from('course_session').delete().eq('token_hash',hashToken(value))).error)
    jar.delete(sessionCookie)
    return '로그아웃했습니다.'
  }
  if(op==='claim'||op==='invite')throw new Error('가입은 최신 초대 알림톡에서 진행해 주세요.')
  const classId=required(f,'classId',40)
  const studentOps=['attempt','mockRetry','ask','vocabCheck','vocabStart','vocabSubmit','vocabRetry','studentHomework']
  const beforeSession=performance.now()
  const ownStudent=studentOps.includes(op)?await studentAccount():null
  let teacher=false
  let authorizedWeek: {id:string;start_date:string}|null=null
  if(studentOps.includes(op)){
    if(!ownStudent) throw new Error('수강 권한이 필요합니다.')
    const beforeChecks=performance.now()
    const weekId=required(f,'weekId',40)
    const quizOp=['vocabStart','vocabSubmit','vocabRetry'].includes(op)
    // Read only this account's answers in parallel. Validate enrollment and week before grading.
    const [classes,weekResult,quiz]=await Promise.all([
      activeClasses(ownStudent),
      db.from('week').select('id,start_date,course_policy,course_tasks,class!inner(learning_mode)').eq('id',weekId).eq('class_id',classId).maybeSingle(),
      quizOp?readQuiz(required(f,'testId',40),ownStudent,weekId):undefined,
    ])
    if(!classes.includes(classId)) throw new Error('수강 권한이 필요합니다.')
    checked(weekResult.error)
    if(!weekResult.data) throw new Error('주차를 확인해 주세요.')
    if(op==='ask'){
      const start=(await enrollmentStarts(ownStudent)).get(classId)
      const day=weekResult.data.start_date
      if(!start||!day||day<start||day>new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Seoul'}).format(new Date()))
        throw new Error('수강 중인 수업 주차를 선택해 주세요.')
      let title=required(f,'title',1000)
      if(f.has('exam')){
        const problem=await submittedProblem(ownStudent,required(f,'exam',40),required(f,'seat',2))
        if(!problem||problem.week!==weekId)throw new Error('질문할 문항을 다시 확인해 주세요.')
        title='['+problem.label+'] '+title
        if(title.length>1000)throw new Error('질문 내용을 조금 줄여 주세요.')
      }
      checked((await db.from('course_activity').insert({week_id:weekId,student_id:ownStudent,kind:'question',title,url:null})).error)
      return '질문을 등록했어요.'
    }
    if(quizOp || op==='vocabCheck' || op==='attempt' || op==='mockRetry'){
      // A form opened before a schedule change must follow the same date gate as the task page.
      const today=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Seoul'}).format(new Date())
      if(!weekResult.data.start_date || weekResult.data.start_date>today)
        throw new Error('해당 주차가 시작된 후에 제출할 수 있어요.')
      if(!await canStartExam(ownStudent,classId,weekResult.data.start_date))
        throw new Error('수강 시작일 이전 시험은 제출할 수 없어요.')
    }
    if((op==='attempt'||op==='vocabCheck')&&!allowed(weekResult.data.course_policy,op==='attempt'?'mock':'vocab'))throw new Error('지금은 입력 기간이 아닙니다.')
    if (quiz) {
      if (process.env.NODE_ENV==='development') {
        console.info('[course] session '+Math.round(beforeChecks-beforeSession)+'ms, quiz checks '+Math.round(performance.now()-beforeChecks)+'ms')
      }
      return changeVocabQuiz(f,ownStudent,weekId,op,quiz)
    }
    if(op==='studentHomework'){
      const week=weekResult.data
      const today=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Seoul'}).format(new Date())
      if(!week.start_date || week.start_date>today) throw new Error('수업이 시작된 뒤 제출할 수 있어요.')
      const since=(await enrollmentStarts(ownStudent)).get(classId)
      if(!since||week.start_date<since) throw new Error('수강 시작일 이전 숙제는 제출할 수 없어요.')
      return recordHomework({classId,weekId,student:ownStudent,mode:'student',form:f})
    }
    authorizedWeek=weekResult.data
  }else{
    const staff=await staffClasses(field(f,'role')==='assistant')
    if(!staff.classes.some(c=>c.id===classId)) throw new Error('담당 반 권한이 필요합니다.')
    teacher=staff.teacher
  }
  const target=ownStudent || field(f,'studentId')
  if(op==='correctHomework'){
    const weekId=required(f,'weekId',40)
    if(!target||!(await activeClasses(target)).includes(classId)) throw new Error('수강 명단을 확인해 주세요.')
    return recordHomework({classId,weekId,student:target,mode:'staff',form:f})
  }
  if(op==='homeworkSheet'){
    if(!target) throw new Error('학생을 선택해 주세요.')
    const weekId=required(f,'weekId',40)
    // Only read within the authorized class. Check enrollment before using any sheet.
    const [classes,lookup]=await Promise.all([
      activeClasses(target),
      db.from('week').select('id,course_tasks,class!inner(learning_mode),course_homework_sheet(id,submitted,completed,remaining,revision,checks)')
        .eq('id',weekId).eq('class_id',classId).eq('course_homework_sheet.student_id',target).maybeSingle(),
    ])
    if(!classes.includes(classId)) throw new Error('수강 명단을 확인해 주세요.')
    checked(lookup.error)
    const week=lookup.data
    if(!week) throw new Error('주차를 확인해 주세요.')
    const previous=week.course_homework_sheet[0]
    if(week.course_tasks?.length||!previous?.submitted) throw new Error('이 주차 숙제는 학생이 직접 제출합니다.')
    return recordHomework({classId,weekId,student:target,mode:'paper',form:f})
  }
  if(!ownStudent && target && !(await activeClasses(target)).includes(classId)) throw new Error('수강 명단을 확인해 주세요.')

  if(op==='revoke'){
    if(!target)throw new Error('조교 관리에서 담당 반을 해제해 주세요.')
    if(!teacher) throw new Error('강사 권한이 필요합니다.')
    const kind=required(f,'kind',10)
    if(kind!=='linked' && kind!=='invite') throw new Error('해제 대상을 확인해 주세요.')
    // An invitation can be claimed or reissued while the confirmation is open.
    const query=db.from('course_membership').delete()
      .eq('id',required(f,'membership',40)).eq('student_id',target)
    if(kind==='linked') query.not('kakao_id','is',null)
    else {
      query.is('kakao_id',null)
      const expires=field(f,'inviteExpires')
      if(expires) query.eq('invite_expires',expires)
      else query.is('invite_expires',null)
    }
    const removed=await query.select('id')
    checked(removed.error)
    if(removed.data?.length!==1) throw new Error('가입 상태가 변경됐어요. 최신 상태를 확인해 주세요.')
    return kind==='linked'?'학생 계정 연결을 해제했어요.':'미사용 초대를 해제했어요.'
  }
  const weekId=required(f,'weekId',40)
  const {data:week,error:weekError}=authorizedWeek?{data:{...authorizedWeek,course_tasks:null},error:null}:await db.from('week').select('id,start_date,course_tasks').eq('id',weekId).eq('class_id',classId).maybeSingle()
  checked(weekError)
  if(!week) throw new Error('주차를 확인해 주세요.')
  if(op==='weekTasks'){
    if(!teacher)throw new Error('강사 권한이 필요합니다.')
    const tasks=field(f,'tasks').split(/\r?\n/).map(t=>t.trim()).filter(Boolean)
    if(tasks.length>20||tasks.join(', ').length>750||tasks.some(t=>t.length>150)||new Set(tasks).size!==tasks.length)throw new Error('항목을 중복 없이 20개 이하로 입력하세요.')
    await assignHomework({classId,weekId},tasks)
    return '체크리스트를 저장했습니다.'
  }
  if(op==='weekPolicy'||op==='correctKey'){
    if(!teacher)throw new Error('강사 권한이 필요합니다.')
    if(op==='weekPolicy'){
      const policy=readPolicy(f,week.start_date)
      const previous=required(f,'previousPolicy',500)
      const update=db.from('week').update({course_policy:policy}).eq('class_id',classId).eq('id',weekId)
      const result=await (previous==='null'?update.is('course_policy',null):update.eq('course_policy',previous)).select('id').maybeSingle()
      checked(result.error)
      if(!result.data)throw new Error('다른 화면에서 설정이 변경됐습니다. 현황을 새로고침한 뒤 다시 확인해 주세요.')
      return '입력·공개 설정을 저장했습니다.'
    }
    const before=JSON.parse(field(f,'before')) as CourseItem[]
    const items=parseCourseItems(f,await loadClassTags(classId))
    if(items.length!==before.length)throw new Error('문항 수를 변경할 수 없습니다.')
    await correctKey(classId,weekId,required(f,'exam',40),before,items.map((item,i)=>({...before[i],...item})))
    return '재채점 완료 · 학부모 결과 공개를 다시 확인하세요.'
  }
  if(op==='vocabVisibility'){
    if(!teacher) throw new Error('강사 권한이 필요합니다.')
    const visible=required(f,'visible',5)
    if(!['true','false'].includes(visible)) throw new Error('공개 여부를 확인해 주세요.')
    const result=await db.from('week').update({vocab_list_public:visible==='true'})
      .eq('id',weekId).eq('class_id',classId).eq('vocab_list_public',visible==='false').select('id').maybeSingle()
    checked(result.error)
    if(!result.data) throw new Error('공개 상태가 변경되었습니다. 다시 확인해 주세요.')
    return '공개 상태를 저장했습니다.'
  }
  if (op==='vocabReview') {
    if (!target) throw new Error('학생을 확인해 주세요.')
    return changeVocabQuiz(f,target,weekId,op)
  }
  if (op === 'vocabCheck') {
    const testId = required(f, 'testId', 40)
    if(!ownStudent)throw Error('학생 계정으로 로그인해 주세요.')
    return gradePaper(f,ownStudent,weekId,testId)
  }
  if(op==='exam'){
    if(!teacher) throw new Error('강사 권한이 필요합니다.')
    const items=parseCourseItems(f,await loadClassTags(classId))
    checked((await addExam(classId,{week_id:weekId,title:required(f,'title',120),items})).error)
    return '시험을 등록했습니다. 주차 홈에서 입력 설정을 확인하세요.'
  }
  if (op === 'examTypes') {
    if (!teacher) throw new Error('강사 권한이 필요합니다.')
    const examId = required(f,'exam',40)
    const [exam,tags] = await Promise.all([
      db.from('course_exam').select('items').eq('id',examId).eq('week_id',weekId).maybeSingle(),
      loadClassTags(classId),
    ])
    checked(exam.error)
    if (!exam.data) throw new Error('시험을 확인해 주세요.')
    const keys = exam.data.items as CourseItem[]
    let count = 0
    const items = keys.map((item,index) => {
      const tagId = field(f,'tagId'+index)
      if (!tagId) return item
      if (!tags.some(tag=>tag.id===tagId) || courseItemTag(item,tags,keys.length,index)) {
        throw new Error((index+1)+'번의 유형이 변경되었습니다. 새로고침 후 확인해 주세요.')
      }
      count++
      return {...item,tagId}
    })
    if (!count) throw new Error('연결할 유형을 선택해 주세요.')
    // Only IDs can change. Guard against a concurrent edit without putting the answer key in the URL.
    let change = db.from('course_exam').update({items}).eq('id',examId).eq('week_id',weekId)
    for (const [index,item] of keys.entries()) {
      const path = 'items->'+index+'->>tagId'
      change = item.tagId ? change.eq(path,item.tagId) : change.is(path,null)
    }
    const saved = await change.select('id')
    checked(saved.error)
    if (saved.data?.length !== 1) throw new Error('시험 유형이 변경되었습니다. 새로고침 후 확인해 주세요.')
    return count+'문항의 유형을 연결했습니다.'
  }
  if(op==='publish'||op==='attempt'||op==='mockRetry'){
    const {data:exam,error}=await db.from('course_exam').select('id,title,items').eq('id',field(f,'exam')).eq('week_id',weekId).single()
    checked(error)
    if(!exam) throw new Error('시험을 확인해 주세요.')
    if(op==='publish'){
      if(!teacher) throw new Error('강사 권한이 필요합니다.')
      checked((await db.from('course_exam').update({results_public:true}).eq('id',exam.id)).error)
      return '학부모에게 결과를 공개했습니다.'
    }
    if(!ownStudent) throw new Error('학생 계정이 필요합니다.')
    const studentId=ownStudent
    const scope={classId,weekId,student:studentId,exam:exam.id,items:exam.items}
    if(op==='mockRetry'){
      const key={exam_id:exam.id,student_id:studentId}
      const {data:original,error}=await db.from('course_attempt').select('*').match(key).single()
      checked(error)
      if(!original?.retry_rounds) throw new Error('복습 기록을 확인해 주세요.')
      const rounds=original.retry_rounds
      const round=nextMockRound(exam.items,original.answers,rounds,f)
      if(!await saveAttempt({...scope,answers:original.answers},{rounds,round}))
        throw new Error('이미 제출한 회차입니다. 새로고침해 주세요.')
      return round.remaining.length?'남은 오답 '+round.remaining.length+'개를 다시 풀어 주세요.':'모든 오답을 해결했어요.'
    }
    const answers:unknown=JSON.parse(field(f,'answers'))
    if(!validCourseAnswers(answers,exam.items.length)) throw new Error('답안 형식을 확인해 주세요.')
    if(!answers.some(Boolean)) throw new Error('답을 한 개 이상 입력해 주세요.')
    if(!await saveAttempt({...scope,answers}))return '이미 제출한 시험입니다. 최초 답안을 유지합니다.'
    const left=pendingMock(exam.items,answers,[]).length
    const {score,total}=gradeCourseAttempt(exam.items,answers)
    return score+' / '+total+'점 · '+(left?'오답 '+left+'개 · 자유 복습 가능':'모든 문제를 맞혔어요.')
  }
  if(op==='activity'){
    const kind=field(f,'kind')
    if(!['material','makeup','question'].includes(kind) || (kind!=='material'&&!target)) throw new Error('학생과 활동 종류를 확인해 주세요.')
    if(!teacher && kind==='material') throw new Error('강사만 배정할 수 있습니다.')
    const url=field(f,'url')
    if(url && !/^https?:\/\//i.test(url)) throw new Error('http 또는 https 링크를 입력해 주세요.')
    if(kind==='makeup'&&!url) throw new Error('보강 영상 링크를 입력해 주세요.')
    const title=required(f,'title',1000)
    if(kind==='makeup')await saveActivity(classId,weekId,{kind,student:target,title,url,notify:!!teacher})
    else checked((await db.from('course_activity').insert({week_id:weekId,student_id:kind==='material'?null:target,kind,title,url:url||null})).error)
    return '기록했습니다.'
  }
  if(op==='attendance'){
    const status=field(f,'attendance'),date=field(f,'date')
    if(!target||!['present','late','absent'].includes(status)||!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error('출결 입력을 확인해 주세요.')
    scheduleAttendance(await editAttendance(classId,date,[{student_id:target,status,notify:f.get('notify')==='yes',
      ...(f.has('expected')?{expected:field(f,'expected')}:{})}]))
    return '출결을 기록했습니다.'
  }
  if(op==='review'){
    const id=field(f,'activity')
    const state=field(f,'state')
    if(state!=='confirmed'&&state!=='revise')throw new Error('확인할 질문이 없습니다.')
    const first=await saveActivity(classId,weekId,{kind:'question',id,version:field(f,'version'),state,note:required(f,'staff_note',3000)})
    if(teacher&&first){
      after(async()=>{
        try{await dispatchAnswerNotice(id,first.student_id,classId,first.version)}
        catch{console.error('질문 답변 알림 처리 실패')}
      })
    }
    return '반영했습니다.'
  }
  throw new Error('지원하지 않는 요청입니다.')
}
function transient(error:unknown) {
  return !!error && typeof error==='object' && 'message' in error &&
    /fetch failed|network error|timeout|timed out|ECONNRESET|connection reset/i.test(String(error.message))
}

export async function courseAction(_: {ok:boolean;message:string},f:FormData) {
  try{
    const started=performance.now()
    const message=await mutate(f).catch(async error=>{
      if (field(f,'op')!=='vocabSubmit' || !transient(error)) throw error
      // The original revision still guards this retry against concurrent submissions.
      return mutate(f)
    })
    const op=field(f,'op')
    if (process.env.NODE_ENV==='development' && ['vocabCheck','vocabRetry','vocabSubmit','attempt'].includes(op)) {
      console.info('[course] '+op+' saved in '+Math.round(performance.now()-started)+'ms')
    }
    // Return the committed result directly. Task and report reads are request-scoped.
    if (typeof message!=='string') return {ok:true,...message}
    // Both sheet panels refresh their own roster after a burst of entries.
    if (op==='attempt'||(op==='homeworkSheet'&&field(f,'panelRefresh')==='yes')) return {ok:true,message}
    if(op==='mockRetry') revalidatePath('/course/task/omr/'+field(f,'exam'))
    revalidatePath('/course')
    revalidatePath('/course/manage')
    revalidatePath('/dashboard/[classId]/weeks/[weekId]/operations','page')
    revalidatePath('/course/questions')
    revalidatePath('/course/task/[kind]/[id]','page')
    if (['exam','examTypes','publish','attempt','vocabCheck','vocabStart','vocabSubmit','vocabRetry','vocabReview','studentHomework','correctHomework'].includes(String(f.get('op')))) {
      revalidatePath('/dashboard/'+f.get('classId')+'/weeks/'+f.get('weekId'))
    }
    revalidatePath('/share/[token]','page')
    return {ok:true,message}
  }catch(error){
    if (transient(error)) return {ok:false,message:field(f,'op')==='vocabSubmit'?'연결이 불안정합니다. 선택한 답을 유지했으니 다시 제출해 주세요.':'연결이 불안정합니다. 저장 여부를 확인해 주세요.'}
    if (!(error instanceof Error)) console.error('[course] action failed',field(f,'op'),error && typeof error==='object' && 'code' in error ? error.code : 'unknown')
    return {ok:false,message:error instanceof Error?error.message:'저장하지 못했습니다.'}
  }
}
