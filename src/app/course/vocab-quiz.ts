import {finishFailedQuiz} from '@/lib/services/learning-grade'
import { createServiceClient } from '@/lib/supabase/service'
import { after } from 'next/server'
import { dispatchCourseRetryNotice } from '@/lib/course-retry-delivery'
import { vocabMistakes, paperResult, sourceWords, gradeQuizAnswer, retryRound, roundStatus, type SourceItem, type QuizRound, type SelfMark } from '@/lib/course-vocab-quiz'

export function notifyVocabRetry(testId:string,studentId:string) {
  after(async () => {
    try { await dispatchCourseRetryNotice(testId, studentId) }
    catch { console.error('[course] 재시험 알림 처리 실패') }
  })
}

export async function readQuiz(testId:string, studentId:string, weekId:string) {
  const db=createServiceClient()
  return Promise.all([
    db.from('vocab_test').select('id').eq('id', testId).eq('week_id', weekId).single(),
    db.from('course_vocab_check').select('revision,marked_items,online_rounds')
      .eq('test_id', testId).eq('student_id', studentId).single(),
  ] as const)
}

function receipt(rounds:QuizRound[],revision:number,message:string) {
  const index=rounds.length-1
  const current=rounds[index]
  const status=roundStatus(current,index)
  return {message,quiz:{
    revision,status,total:current.length,correct:current.filter(item=>item.verdict==='correct').length,
    completed:status==='passed' && index>0?vocabMistakes([],rounds,[]).filter(item=>item.completed):[],
    wrong:current.filter(item=>item.verdict==='wrong').map(({word,answer,meaning})=>({word,answer,meaning})),
    right:current.filter(item=>item.verdict==='correct').map(({word,meaning})=>({word,meaning})),
  }}
}

export async function changeVocabQuiz(
  form: FormData, studentId: string, weekId: string, op: string,
  loaded?: Awaited<ReturnType<typeof readQuiz>>,
) {
  const db = createServiceClient()
  const testId = String(form.get('testId') ?? '')
  const [test,check] = loaded ?? await readQuiz(testId,studentId,weekId)
  if (test.error && test.error.code!=='PGRST116') throw test.error
  if (test.error) throw new Error('현재 주차의 단어시험을 확인해 주세요.')
  if (check.error) throw check.error
  const original = form.get('revision')
  if (String(check.data.revision) !== original) {
    // A committed write may lose its HTTP response. Only acknowledge the exact same answers.
    const rounds = check.data.online_rounds as QuizRound[]
    const index = rounds.length - 1
    if (op==='vocabSubmit' && original!==null && check.data.revision===Number(original)+1 &&
        rounds[index]?.length && rounds[index].every(item=>!item.paper && item.verdict &&
          item.answer===gradeQuizAnswer(item,rounds[0],index,form).answer)) return receipt(rounds,check.data.revision,'이미 제출한 답안입니다.')
    throw new Error('기록이 변경되었습니다. 새로고침 후 확인해 주세요.')
  }
  const rounds = check.data.online_rounds as QuizRound[]
  const index = rounds.length - 1
  const current = rounds[index]
  let next: QuizRound[]
  if (op === 'vocabStart' && !current) {
    const source = await db.from('vocab_test_item').select('id,vocab_word(english_word,correct_answer),vocab_word_variant(word,meaning)')
      .eq('vocab_test_id', testId)
    if (source.error) throw new Error('단어 목록을 읽지 못했습니다.')
    const paper=paperResult(sourceWords(source.data as unknown as SourceItem[]),check.data.marked_items as SelfMark[])
    next=roundStatus(paper,0)==='retry'?[paper,retryRound(paper,0)]:[paper]
  } else if (op === 'vocabSubmit' && current && roundStatus(current,index) === 'open') {
    const graded = current.map(item=>gradeQuizAnswer(item,rounds[0],index,form))
    next = [...rounds.slice(0,index), graded]
  } else if (op === 'vocabRetry' && current) {
    next = [...rounds, retryRound(current,index)]
  } else if (op === 'vocabReview' && current && roundStatus(current,index) === 'review') {
    const reviewed = current.map(item => {
      if (item.verdict !== 'review') return item
      const verdict = form.get('decision-' + item.id)
      if (verdict !== 'correct' && verdict !== 'wrong') throw new Error('각 답안의 정오를 선택해 주세요.')
      return { ...item, verdict } as typeof item
    })
    next = [...rounds.slice(0,index), reviewed]
  } else throw new Error('현재 시험 상태를 다시 확인해 주세요.')
  const started=performance.now()
  if(index===0&&(op==='vocabReview'||op==='vocabSubmit')&&roundStatus(next[0],0)==='retry'){
    if(await finishFailedQuiz(testId,studentId,check.data.revision,next[0]))notifyVocabRetry(testId,studentId)
    return op==='vocabSubmit'?receipt(next,check.data.revision+1,'시험 기록을 반영했습니다.'):'시험 기록을 반영했습니다.'
  }
  const saved = await db.from('course_vocab_check').update({ updated_at:new Date().toISOString(), online_rounds: next, revision: check.data.revision + 1 })
    .eq('test_id', testId).eq('student_id', studentId).eq('revision',check.data.revision).select('revision').single()
  if (process.env.NODE_ENV==='development') console.info('[course] quiz update '+Math.round(performance.now()-started)+'ms')
  if (saved.error && saved.error.code!=='PGRST116') throw saved.error
  if (saved.error) throw new Error('저장하지 못했습니다. 새로고침 후 다시 확인해 주세요.')
  if (op==='vocabSubmit') return receipt(next,saved.data.revision,'시험 기록을 반영했습니다.')
  return '시험 기록을 반영했습니다.'
}
