'use server'

import { dayLabel, missingPaper, validateSheet } from '@/lib/homework-sheet'
import { paperResult, sourceWords, type SelfMark, type SourceItem } from '@/lib/course-vocab-quiz'
import { changeVocabQuiz, readQuiz, notifyVocabRetry } from './vocab-quiz'
import { after } from 'next/server'
import { nextMockRound, pendingMock } from '@/lib/mock-retries'
import { dispatchMockNotice, dispatchHomeworkNotice } from '@/lib/course-retry-delivery'
import { cookies } from 'next/headers'
import { revalidatePath } from 'next/cache'
import { requiresCoursePhone } from "@/lib/course-kakao-phone"
import { activeClasses, courseIdentity, courseToken, hashToken, sessionCookie, staffClasses, studentAccount } from '@/lib/course-access'
import { courseItemTag, parseCourseItems, validCourseAnswers, type CourseItem } from '@/lib/course-exam'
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
async function mutate(f:FormData) {
  const db=createServiceClient()
  const op=field(f,'op')
  if(op==='logout'){
    const jar=await cookies()
    const value=jar.get(sessionCookie)?.value
    if(value) checked((await db.from('course_session').delete().eq('token_hash',hashToken(value))).error)
    jar.delete(sessionCookie)
    return '로그아웃했습니다.'
  }
  if(op==='claim'){
    const token = (await cookies()).get(sessionCookie)?.value
    if (!token) throw new Error('로그인이 필요합니다.')
    const inviteHash = hashToken(required(f,'code',80))
    const { data, error } = await db.rpc('claim_course_invite', {
      p_token_hash: hashToken(token), p_invite_hash: inviteHash,
    })
    checked(error)
    if (data === 'phone_required' && !requiresCoursePhone()) {
      // The RPC already verified the session and invitation. Consume only the same
      // unclaimed student code, keeping the unique Kakao account constraint.
      const account = await courseIdentity()
      if (!account) throw new Error('다시 로그인해 주세요.')
      const linked = await db.from('course_membership')
        .update({ kakao_id: account, invite_hash: null, invite_expires: null })
        .eq('invite_hash', inviteHash).is('kakao_id', null).not('student_id', 'is', null)
        .gt('invite_expires', new Date().toISOString()).select('id').maybeSingle()
      if (linked.error?.code === '23505') throw new Error('이미 다른 학생과 연결된 카카오 계정입니다.')
      checked(linked.error)
      if (!linked.data) throw new Error('코드가 만료되었거나 이미 연결된 계정입니다.')
      return '연결했습니다.'
    }
    if (data === 'phone_required') throw new Error('학생 가입에는 카카오 전화번호 동의가 필요합니다. 학생 카카오 로그인을 다시 진행해 주세요.')
    if (data === 'login_required') throw new Error('다시 로그인해 주세요.')
    if (data !== 'linked') throw new Error('코드가 만료되었거나 이미 연결된 계정입니다.')
    return '연결했습니다.'
  }
  const classId=required(f,'classId',40)
  const studentOps=['attempt','mockRetry','respond','ask','vocabCheck','vocabStart','vocabSubmit','vocabRetry']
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
      db.from('week').select('id,start_date').eq('id',weekId).eq('class_id',classId).maybeSingle(),
      quizOp?readQuiz(required(f,'testId',40),ownStudent,weekId):undefined,
    ])
    if(!classes.includes(classId)) throw new Error('수강 권한이 필요합니다.')
    checked(weekResult.error)
    if(!weekResult.data) throw new Error('주차를 확인해 주세요.')
    if(quizOp || op==='vocabCheck' || op==='attempt' || op==='mockRetry'){
      // A form opened before a schedule change must follow the same date gate as the task page.
      const today=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Seoul'}).format(new Date())
      if(!weekResult.data.start_date || weekResult.data.start_date>today)
        throw new Error('해당 주차가 시작된 후에 제출할 수 있어요.')
    }
    if (quiz) {
      if (process.env.NODE_ENV==='development') {
        console.info('[course] session '+Math.round(beforeChecks-beforeSession)+'ms, quiz checks '+Math.round(performance.now()-beforeChecks)+'ms')
      }
      return changeVocabQuiz(f,ownStudent,weekId,op,quiz)
    }
    authorizedWeek=weekResult.data
  }else{
    const staff=await staffClasses(field(f,'role')==='assistant')
    if(!staff.classes.some(c=>c.id===classId)) throw new Error('담당 반 권한이 필요합니다.')
    teacher=staff.teacher
  }
  const target=ownStudent || field(f,'studentId')
  if(!ownStudent && target && !(await activeClasses(target)).includes(classId)) throw new Error('수강 명단을 확인해 주세요.')

  if(op==='invite'){
    if(!teacher) throw new Error('강사 권한이 필요합니다.')
    const code=courseToken()
    const invite={invite_hash:hashToken(code),invite_expires:new Date(Date.now()+86400000).toISOString()}
    if(target){
      const {data:existing,error}=await db.from('course_membership').select('id,kakao_id').eq('student_id',target).maybeSingle()
      checked(error)
      if(existing?.kakao_id) throw new Error('이미 학생 계정이 연결되어 있습니다.')
      if(existing){
        const changed=await db.from('course_membership').update(invite).eq('id',existing.id).is('kakao_id',null).select('id').single()
        checked(changed.error)
      }else checked((await db.from('course_membership').insert({...invite,student_id:target})).error)
    }else checked((await db.from('course_membership').insert({...invite,class_id:classId})).error)
    return '24시간 유효한 일회용 코드　'+code
  }
  if(op==='revoke'){
    if(!teacher) throw new Error('강사 권한이 필요합니다.')
    const query=db.from('course_membership').delete().eq('id',required(f,'membership',40))
    checked((await (target?query.eq('student_id',target):query.eq('class_id',classId))).error)
    return '연결 또는 초대를 해제했습니다.'
  }
  const weekId=required(f,'weekId',40)
  const {data:week,error:weekError}=authorizedWeek?{data:authorizedWeek,error:null}:await db.from('week').select('id,start_date').eq('id',weekId).eq('class_id',classId).maybeSingle()
  checked(weekError)
  if(!week) throw new Error('주차를 확인해 주세요.')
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
  if(op==='homeworkSheet'){
    if(!target) throw new Error('학생을 선택해 주세요.')
    const {data:previous,error:lookupError}=await db.from('course_homework_sheet')
      .select('id,submitted,completed,remaining,revision,checks').eq('week_id',weekId).eq('student_id',target).maybeSingle()
    checked(lookupError)
    validateSheet(f,previous)
    const lines=(key:string)=>f.getAll(key).flatMap(v=>String(v).split(/\r?\n/)).map(v=>v.trim()).filter(Boolean)
    const completed=lines('completed'), remaining=lines('remaining'), items=[...completed,...remaining]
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
  if (op==='vocabReview') {
    if (!target) throw new Error('학생을 확인해 주세요.')
    return changeVocabQuiz(f,target,weekId,op)
  }
  if (op === 'vocabCheck') {
    const testId = required(f, 'testId', 40)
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
    const row = {test_id:testId, student_id:ownStudent, marked_items:marked, online_rounds:[paperResult(sourceWords(items as unknown as SourceItem[]),marked)], updated_at:new Date().toISOString()}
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
    if(missed.size&&ownStudent) notifyVocabRetry(testId,ownStudent)
    return missed.size?'오답 '+missed.size+'개를 다시 풀어 주세요.':'단어시험을 통과했어요.'
  }
  if(op==='exam'){
    if(!teacher) throw new Error('강사 권한이 필요합니다.')
    const items=parseCourseItems(f,await loadClassTags(classId))
    checked((await db.from('course_exam').insert({week_id:weekId,title:required(f,'title',120),items})).error)
    return '시험을 열었습니다.'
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
    const notify=(revision:number,count:number)=>{
      if(count) after(async()=>{
        try{await dispatchMockNotice(exam.id,studentId,exam.title,revision,count)}
        catch{console.error('[course] 모의고사 재시험 알림 처리 실패')}
      })
    }
    if(op==='mockRetry'){
      const key={exam_id:exam.id,student_id:studentId}
      const {data:original,error}=await db.from('course_attempt').select('*').match(key).single()
      checked(error)
      if(!original?.retry_rounds) throw new Error('재시험 설정을 확인해 주세요.')
      const rounds=original.retry_rounds
      const round=nextMockRound(exam.items,original.answers,rounds,f)
      const saved=await db.from('course_attempt').update({retry_rounds:[...rounds,round],retry_notice:null,retry_message_id:null})
        .match(key).eq('retry_count',rounds.length).select('exam_id').maybeSingle()
      checked(saved.error)
      if(!saved.data) throw new Error('이미 제출한 회차입니다. 새로고침해 주세요.')
      notify(rounds.length+1,round.remaining.length)
      return round.remaining.length?'남은 오답 '+round.remaining.length+'개를 다시 풀어 주세요.':'모든 오답을 해결했어요.'
    }
    const answers:unknown=JSON.parse(field(f,'answers'))
    if(!validCourseAnswers(answers,exam.items.length)) throw new Error('답안 형식을 확인해 주세요.')
    const saved=await db.from('course_attempt').insert({exam_id:exam.id,student_id:studentId,answers})
    if(saved.error?.code==='23503') throw new Error('이 회차의 응시 대상이 아닙니다.')
    if(saved.error?.code==='23505') return '이미 제출한 시험입니다. 최초 답안을 유지합니다.'
    checked(saved.error)
    const left=pendingMock(exam.items,answers,[]).length
    notify(0,left)
    return left?'오답 '+left+'개가 있어요. 다시 풀어 주세요.':'모든 문제를 맞혔어요.'
  }
  if(op==='activity'||op==='ask'){
    const kind=op==='ask'?'question':field(f,'kind')
    if(!['material','homework','makeup','question'].includes(kind) || (kind!=='material'&&!target)) throw new Error('학생과 활동 종류를 확인해 주세요.')
    if(!teacher && ['material','homework'].includes(kind)) throw new Error('강사만 배정할 수 있습니다.')
    const url=field(f,'url')
    if(url && !/^https?:\/\//i.test(url)) throw new Error('http 또는 https 링크를 입력해 주세요.')
    if(kind==='makeup'&&!url) throw new Error('보강 영상 링크를 입력해 주세요.')
    checked((await db.from('course_activity').insert({week_id:weekId,student_id:kind==='material'?null:target,kind,title:required(f,'title',1000),url:url||null})).error)
    return '기록했습니다.'
  }
  if(op==='attendance'){
    const status=field(f,'attendance'),date=field(f,'date')
    if(!target||!['present','late','absent'].includes(status)||!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error('출결 입력을 확인해 주세요.')
    checked((await db.from('attendance').upsert({student_id:target,class_id:classId,date,status},{onConflict:'class_id,student_id,date'})).error)
    return '출결을 기록했습니다.'
  }
  if (op === 'followup') {
    const count = Number(field(f, 'count'))
    if (![0, 1].includes(count)) throw new Error('확인 차수를 확인해 주세요.')
    const saved = await db.from('course_activity').update({ followups: count + 1, updated_at: new Date().toISOString() })
      .eq('id', field(f, 'activity')).eq('week_id', weekId).eq('kind', 'homework').in('state', ['open','revise'])
      .eq('updated_at', field(f, 'version')).eq('followups', count).select('id').single()
    checked(saved.error)
    return '미완료 숙제 확인을 기록했습니다.'
  }
  if(op==='respond'||op==='review'){
    const id=field(f,'activity')
    const {data:item,error}=await db.from('course_activity').select('kind,state,student_id,updated_at').eq('id',id).eq('week_id',weekId).single()
    checked(error)
    if(!item || item.updated_at!==field(f,'version')) throw new Error('기록이 변경되었습니다. 새로고침해 주세요.')
    let change
    if(op==='respond'){
      if(item.student_id!==ownStudent || item.kind!=='homework' || item.state==='confirmed') throw new Error('수정할 수 없는 기록입니다.')
      change={state:'submitted',response:required(f,'response',3000)}
    }else{
      const state=field(f,'state')
      if(item.kind==='makeup'||item.kind==='material'||!['confirmed','revise'].includes(state) || (item.kind!=='question'&&item.state!=='submitted')) throw new Error('확인할 제출물이 없습니다.')
      change={state,staff_note:state==='revise'||item.kind==='question'?required(f,'staff_note',3000):field(f,'staff_note')}
    }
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
    if (op==='attempt') return {ok:true,message}
    if(op==='mockRetry') revalidatePath('/course/task/omr/'+field(f,'exam'))
    revalidatePath('/course')
    revalidatePath('/course/manage')
    revalidatePath('/dashboard/[classId]/weeks/[weekId]/operations','page')
    revalidatePath('/course/questions')
    revalidatePath('/course/task/[kind]/[id]','page')
    if (['exam','examTypes','publish','attempt','vocabCheck','vocabStart','vocabSubmit','vocabRetry','vocabReview'].includes(String(f.get('op')))) {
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
