'use server'

import { allowed,readPolicy,finalized } from '@/lib/week-policy'
import { paper as onlinePaper } from './online/service'
import { dayLabel, missingPaper, validateSheet } from '@/lib/homework-sheet'
import { reviseHomework } from '@/lib/homework-progress'
import { confirmationRound, sourceWords, type SelfMark, type SourceItem } from '@/lib/course-vocab-quiz'
import { changeVocabQuiz, readQuiz } from './vocab-quiz'
import { scheduleAttendance } from '@/lib/attendance-delivery'
import { after } from 'next/server'
import { nextMockRound, pendingMock } from '@/lib/mock-retries'
import { dispatchHomeworkNotice } from '@/lib/course-retry-delivery'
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
async function updateChecklist(f:FormData,weekId:string,student:string,tasks:string[],staff:boolean) {
  const db=createServiceClient()
  const {data:sheet,error}=await db.from('course_homework_sheet').select('id,revision,completed,remaining')
    .eq('week_id',weekId).eq('student_id',student).eq('submitted',true).maybeSingle()
  checked(error)
  const stale='과제 기록이 변경됐어요. 화면을 새로 열어 확인해 주세요.'
  if(!sheet||String(sheet.revision)!==field(f,'revision')||field(f,'taskVersion')!==JSON.stringify(tasks)) throw new Error(stale)
  const next=reviseHomework(tasks,sheet,f.getAll('doneTask'),staff)
  const saved=await db.from('course_homework_sheet').update(next).eq('id',sheet.id).eq('revision',sheet.revision)
    .eq('student_id',student).eq('submitted',true).select('id').maybeSingle()
  checked(saved.error)
  if(!saved.data) throw new Error(stale)
  // Dispatch also checks the current revision before sending any queued notice.
  await db.from('course_homework_notice').update({status:'superseded'}).eq('sheet_id',sheet.id)
    .lt('revision',next.revision).eq('status','pending')
  return next.remaining.length?'과제 기록을 저장했어요.':'모든 과제를 완료했어요.'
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
    if((quizOp||op==='vocabCheck'||op==='attempt'||op==='mockRetry'||op==='studentHomework')&&finalized(weekResult.data.course_policy))
      throw new Error('최종 종료된 주차입니다. 선생님께 연장을 요청해 주세요.')
    if(quizOp || op==='vocabCheck' || op==='attempt' || op==='mockRetry'){
      // A form opened before a schedule change must follow the same date gate as the task page.
      const today=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Seoul'}).format(new Date())
      if(!weekResult.data.start_date || weekResult.data.start_date>today)
        throw new Error('해당 주차가 시작된 후에 제출할 수 있어요.')
      if((op==='attempt'||op==='vocabCheck') && !await canStartExam(ownStudent,classId,weekResult.data.start_date,weekId,op==='attempt'?'mock':'vocab'))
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
      if((week.class as unknown as {learning_mode:string}|undefined)?.learning_mode!=='csat') throw new Error('학생 직접 제출 과제가 없습니다.')
      const since=(await enrollmentStarts(ownStudent)).get(classId)
      if(!since||week.start_date<since) throw new Error('수강 시작일 이전 과제는 제출할 수 없어요.')
      const tasks: string[]=week.course_tasks??[]
      const marked=new Set(f.getAll('doneTask'))
      if(!tasks.length||field(f,'taskVersion')!==JSON.stringify(tasks)||[...marked].some(item=>typeof item!=='string'||!tasks.includes(item))){
        throw new Error('과제 항목이 바뀌었어요. 화면을 새로 열어 주세요.')
      }
      if(f.has('revision')) return updateChecklist(f,weekId,ownStudent,tasks,false)
      const saved=await db.from('course_homework_sheet').insert({
        week_id:week.id,student_id:ownStudent,submitted:true,
        completed:tasks.filter(task=>marked.has(task)),remaining:tasks.filter(task=>!marked.has(task)),
      }).select('id,revision').single()
      if(saved.error?.code==='23505') throw new Error('이미 제출된 과제예요.')
      checked(saved.error)
      const remaining=tasks.filter(task=>!marked.has(task))
      if(remaining.length) after(async()=>{
        if(!saved.data)return
        const queued=await db.from('course_homework_notice').insert({
          sheet_id:saved.data.id,revision:saved.data.revision,stage:0,items:remaining,
        }).select('id').single()
        if(queued.data) await dispatchHomeworkNotice(queued.data.id,ownStudent)
        else console.error('[course] 과제 알림 등록 실패')
      })
      return '과제 체크리스트를 제출했어요.'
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
    const {data:week,error}=await db.from('week').select('course_tasks,class!inner(learning_mode)')
      .eq('id',weekId).eq('class_id',classId).eq('class.learning_mode','csat').maybeSingle()
    checked(error)
    if(!week?.course_tasks?.length) throw new Error('과제 목록을 확인해 주세요.')
    return updateChecklist(f,weekId,target,week.course_tasks,true)
  }
  if(op==='homeworkSheet'){
    if(!target) throw new Error('학생을 선택해 주세요.')
    const weekId=required(f,'weekId',40)
    const authorized=performance.now()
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
    if((week.class as unknown as {learning_mode:string}|undefined)?.learning_mode==='csat'&&week.course_tasks?.length) throw new Error('이 주차 과제는 학생이 직접 제출합니다.')
    const previous=week.course_homework_sheet[0]??null
    const loaded=performance.now()
    let custom:string[]=[]
    if(!previous&&field(f,'submitted')==='yes'){
      custom=week.course_tasks??[]
    }
    if(custom.length){
      if(field(f,'taskVersion')!==JSON.stringify(custom)||field(f,'revision')!=='-1'||f.has('completed')||f.has('remaining')||f.has('dayStatus0'))throw new Error('체크리스트가 변경되었습니다. 다시 열어 주세요.')
    }else validateSheet(f,previous)
    const lines=(key:string)=>f.getAll(key).flatMap(v=>String(v).split(/\r?\n/)).map(v=>v.trim()).filter(Boolean)
    const completed=lines('completed'), remaining=lines('remaining'), items=[...completed,...remaining]
    for(const name of custom)(f.getAll('doneTask').includes(name)?completed:remaining).push(name)
    const paper=f.has('dayStatus0') && field(f,'submitted')==='yes'
    const dayRows=Array.from({length:5},(_,i)=>{
      const status=field(f,'dayStatus'+i)
      const label=dayLabel(i)
      if(paper&&status==='완료') completed.push(label)
      if(paper&&status==='미완료') remaining.push(label)
      return {date:field(f,'date'+i),duration:field(f,'duration'+i),graded:field(f,'graded'+i),review:field(f,'review'+i)}
    })
    const questions=[0,1,2].map(i=>({number:field(f,'number'+i),text:field(f,'text'+i),answer:field(f,'answer'+i)}))
      .filter(q=>q.number||q.text||q.answer)
    const log={days:dayRows,questions,correct:field(f,'correct'),longest:field(f,'longest'),reason:field(f,'reason'),teacher:field(f,'teacher')}
    const validNumber=(value:string,min:number)=>/^\d{1,2}$/.test(value)&&Number(value)>=min&&Number(value)<=25
    if(paper&&(JSON.stringify(log).length>12000||questions.some(q=>!validNumber(q.number,1)||!q.text||q.text.length>900||q.answer.length>1000)||
      (log.correct&&!validNumber(log.correct,0))||(log.longest&&!validNumber(log.longest,1)))) throw new Error('문항 번호와 질문 내용을 확인해 주세요.')
    if(f.has('dayStatus0')&&!paper&&(questions.length||dayRows.some(d=>Object.values(d).some(Boolean))||
      log.correct||log.longest||log.reason||log.teacher||[0,1,2,3,4].some(i=>field(f,'dayStatus'+i))))
      throw new Error('학습 기록을 입력한 경우 제출 여부를 확인해 주세요.')
    const revision=Number(required(f,'revision',10)), question=field(f,'question')
    if(!Number.isInteger(revision)||revision < -1||question.length>1000||new Set(items).size!==items.length||
      items.join(', ').length>750||items.some(v=>v.length>150)||!['yes','no'].includes(field(f,'submitted')))
      throw new Error('제출 여부와 항목을 확인해 주세요. 중복 항목은 한 번만 입력합니다.')
    const args={p_week:weekId,p_student:target,p_revision:revision,
      p_submitted:field(f,'submitted')==='yes',p_completed:completed,p_remaining:remaining,p_question:question}
    const saved=paper?await db.rpc('save_course_learning_log',{...args,p_log:log}):await db.rpc('save_homework_sheet',args)
    if(process.env.NODE_ENV==='development'){
      console.info('[homeworkSheet] ms', {access:Math.round(authorized-beforeSession),
        lookup:Math.round(loaded-authorized),save:Math.round(performance.now()-loaded)})
    }
    if(saved.error) throw new Error('접수 기록을 저장하지 못했습니다. 최신 기록을 확인해 주세요.')
    let notice=saved.data
    // The existing RPC enqueues incomplete checklist items only. Keep the checklist
    // empty for a missing sheet and record its single notice separately.
    if (!notice && !args.p_submitted) {
      const {data:missing}=await db.from('course_homework_sheet').select('id')
        .eq('week_id',weekId).eq('student_id',target).eq('revision',revision+1).eq('submitted',false).maybeSingle()
      if (!missing) return '미제출 기록을 저장했습니다. 알림 상태를 확인해 주세요.'
      const queued=await db.from('course_homework_notice').insert({
        sheet_id:missing.id,revision:revision+1,stage:revision+1,items:[missingPaper],
      }).select('id').single()
      if (queued.error) return '미제출 기록은 저장됐지만 알림 등록에 실패했습니다.'
      notice=queued.data.id
    }
    if(notice){
      try { await dispatchHomeworkNotice(notice,target) }
      catch { return '접수 기록을 저장했습니다. 알림톡 상태를 확인해 주세요.' }
    }
    return '숙제지 확인 기록을 저장했습니다.'
  }
  if(!ownStudent && target && !(await activeClasses(target)).includes(classId)) throw new Error('수강 명단을 확인해 주세요.')

  if(op==='revoke'){
    if(!target)throw new Error('조교 관리에서 담당 반을 해제해 주세요.')
    if(!teacher) throw new Error('강사 권한이 필요합니다.')
    const query=db.from('course_membership').delete().eq('id',required(f,'membership',40))
    checked((await (target?query.eq('student_id',target):query.eq('class_id',classId))).error)
    return '연결 또는 초대를 해제했습니다.'
  }
  const weekId=required(f,'weekId',40)
  const {data:week,error:weekError}=authorizedWeek?{data:{...authorizedWeek,course_tasks:null},error:null}:await db.from('week').select('id,start_date,course_tasks').eq('id',weekId).eq('class_id',classId).maybeSingle()
  checked(weekError)
  if(!week) throw new Error('주차를 확인해 주세요.')
  if(op==='weekTasks'){
    if(!teacher)throw new Error('강사 권한이 필요합니다.')
    const tasks=field(f,'tasks').split(/\r?\n/).map(t=>t.trim()).filter(Boolean)
    if(tasks.length>20||tasks.join(', ').length>750||tasks.some(t=>t.length>150)||new Set(tasks).size!==tasks.length)throw new Error('항목을 중복 없이 20개 이하로 입력하세요.')
    const sheets=await db.from('course_homework_sheet').select('id').eq('week_id',weekId).limit(1)
    checked(sheets.error)
    if(sheets.data?.length)throw new Error('이미 접수된 숙제지가 있어 변경할 수 없습니다.')
    checked((await db.from('week').update({course_tasks:tasks.length?tasks:null,homework_total:tasks.length||5}).eq('class_id',classId).eq('id',weekId).select('id').single()).error)
    return '체크리스트를 저장했습니다.'
  }
  if(op==='extraWeek'){
    if(!teacher||!target)throw new Error('담당 강사와 학생을 확인하세요.')
    const mock=f.has('mock'),vocab=f.has('vocab'),material=f.has('material')
    if(mock){
      const papers=await db.from('course_exam').select('id').eq('week_id',weekId)
      checked(papers.error)
      if(!papers.data?.length)throw new Error('모의고사 등록 후 다시 선택하세요.')
      checked((await db.from('course_exam_recipient').upsert(papers.data.map(p=>({exam_id:p.id,student_id:target})),{onConflict:'exam_id,student_id',ignoreDuplicates:true})).error)
    }
    checked((await db.from('course_week_extra').upsert({week_id:weekId,student_id:target,mock,vocab,material})).error)
    return '지난 주차 접근을 저장했습니다. 기존 제출 기록은 유지됩니다.'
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
    checked((await db.rpc('correct_course_key',{p_week:weekId,p_exam:required(f,'exam',40),p_before:before,p_after:items.map((item,i)=>({...before[i],...item}))})).error)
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
    if(await onlinePaper(testId,true))throw Error('온라인 시험은 학생 앱에서 직접 응시해 주세요.')
    const { data, error } = await db.from('vocab_test').select('vocab_test_item(id,test_number,vocab_word(english_word,correct_answer),vocab_word_variant(word,meaning))')
      .eq('id', testId).eq('week_id', weekId).eq('is_active', true).single()
    checked(error)
    const items = data?.vocab_test_item ?? []
    const missed = new Set(f.getAll('missed').map(String))
    const currentIds = items.map(item => String(item.id)).sort().join(',')
    if (!items.length || currentIds !== field(f, 'itemIds') || [...missed].some(id => !items.some(item => item.id === id))) {
      throw new Error('단어시험 구성이 변경되었습니다. 새로고침해 주세요.')
    }
    const marked = items.map(item => ({ id: item.id, number: item.test_number, missed: missed.has(item.id) }))
    const row = {test_id:testId, student_id:ownStudent, marked_items:marked, online_rounds:[confirmationRound(sourceWords(items as unknown as SourceItem[]),marked)], updated_at:new Date().toISOString()}
    const revision = field(f,'revision')
    const saved = revision === ''
      ? await db.from('course_vocab_check').insert(row)
      : await db.from('course_vocab_check').update({...row,revision:Number(revision)+1})
          .eq('test_id',testId).eq('student_id',ownStudent).eq('revision',Number(revision))
          .eq('online_rounds','[]').select('test_id').single()
    if(revision==='' && saved.error?.code==='23505'){
      // A retried first submission must not replace the paper result or restart the quiz.
      const previous=await db.from('course_vocab_check').select('marked_items')
        .eq('test_id',testId).eq('student_id',ownStudent).single()
      checked(previous.error)
      const original=(previous.data?.marked_items ?? []) as SelfMark[]
      const byId=new Map(original.map(item=>[item.id,item.missed]))
      if(original.length===marked.length && marked.every(item=>byId.get(item.id)===item.missed))
        return '이미 같은 단어시험 결과가 저장되어 있어요.'
      throw new Error('이미 제출한 시험이에요. 이번 입력은 반영되지 않고 최초 결과가 유지돼요.')
    }
    checked(saved.error)
    return '첫 시험 결과를 저장했어요. 온라인 확인시험을 풀어 주세요.'
  }
  if(op==='exam'){
    if(!teacher) throw new Error('강사 권한이 필요합니다.')
    const items=parseCourseItems(f,await loadClassTags(classId))
    checked((await db.from('course_exam').insert({week_id:weekId,title:required(f,'title',120),items})).error)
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
    if(op==='mockRetry'){
      const key={exam_id:exam.id,student_id:studentId}
      const {data:original,error}=await db.from('course_attempt').select('*').match(key).single()
      checked(error)
      if(!original?.retry_rounds) throw new Error('복습 기록을 확인해 주세요.')
      const rounds=original.retry_rounds
      const round=nextMockRound(exam.items,original.answers,rounds,f)
      const saved=await db.from('course_attempt').update({retry_rounds:[...rounds,round],retry_notice:null,retry_message_id:null})
        .match(key).eq('retry_count',rounds.length).select('exam_id').maybeSingle()
      checked(saved.error)
      if(!saved.data) throw new Error('이미 제출한 회차입니다. 새로고침해 주세요.')
      return round.remaining.length?'남은 오답 '+round.remaining.length+'개를 다시 풀어 주세요.':'모든 오답을 해결했어요.'
    }
    const answers:unknown=JSON.parse(field(f,'answers'))
    if(!validCourseAnswers(answers,exam.items.length)) throw new Error('답안 형식을 확인해 주세요.')
    if(!answers.some(Boolean)) throw new Error('답을 한 개 이상 입력해 주세요.')
    const saved=await db.from('course_attempt').insert({exam_id:exam.id,student_id:studentId,answers})
    if(saved.error?.code==='23503') throw new Error('이 회차의 응시 대상이 아닙니다.')
    if(saved.error?.code==='23505') return '이미 제출한 시험입니다. 최초 답안을 유지합니다.'
    checked(saved.error)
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
    checked((await db.from('course_activity').insert({week_id:weekId,student_id:kind==='material'?null:target,kind,title:required(f,'title',1000),url:url||null})).error)
    return '기록했습니다.'
  }
  if(op==='attendance'){
    const status=field(f,'attendance'),date=field(f,'date')
    if(!target||!['present','late','absent'].includes(status)||!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error('출결 입력을 확인해 주세요.')
    const {data,error}=await db.rpc('edit_class_attendance',{p_class:classId,p_date:date,p_rows:[{student_id:target,status,notify:f.get('notify')==='yes',...(f.has('expected')?{expected:field(f,'expected')}:{})}]})
    checked(error)
    scheduleAttendance(data)
    return '출결을 기록했습니다.'
  }
  if(op==='review'){
    const id=field(f,'activity')
    const {data:item,error}=await db.from('course_activity').select('kind,state,student_id,updated_at').eq('id',id).eq('week_id',weekId).single()
    checked(error)
    if(!item || item.updated_at!==field(f,'version')) throw new Error('기록이 변경되었습니다. 새로고침해 주세요.')
    const state=field(f,'state')
    if(item.kind!=='question'||!['confirmed','revise'].includes(state))throw new Error('확인할 질문이 없습니다.')
    const change={state,staff_note:required(f,'staff_note',3000)}
    checked((await db.from('course_activity').update({...change,updated_at:new Date().toISOString()}).eq('id',id).eq('updated_at',item.updated_at).select('id').single()).error)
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
