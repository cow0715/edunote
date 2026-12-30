import 'server-only'
import { createServiceClient } from '@/lib/supabase/service'
import { notifyVocabRetry } from './vocab-quiz'
import { paperResult, sourceWords, type SourceItem } from '@/lib/course-vocab-quiz'
import { prepareVocabPhoto, type VocabTestItemForGrading } from '@/lib/vocab-photo'
import { gradeVocabResponses } from '@/lib/llm/vocab'

const grading = new Set<string>()
const submitted = '이미 채점한 시험이에요. 최초 결과는 변경할 수 없어요.'

export async function gradePaper(form: FormData, student: string, week: string, test: string) {
  const key = student + ':' + test
  if (grading.has(key)) throw Error('채점 중이에요. 잠시 후 결과를 확인해 주세요.')
  grading.add(key)
  try {
    return await submit(form, student, week, test)
  } finally {
    grading.delete(key)
  }
}

async function submit(form: FormData, student: string, week: string, test: string) {
  const db = createServiceClient()
  const previous = await db.from('course_vocab_check').select('test_id')
    .eq('test_id', test).eq('student_id', student).maybeSingle()
  if (previous.error) throw Error('제출 상태를 확인하지 못했어요.')
  if (previous.data) throw Error(submitted)
  if (form.has('missed') || form.get('revision')) throw Error('답안 입력 화면을 새로 열어 주세요.')

  const { data, error } = await db.from('vocab_test')
    .select('item_count,vocab_test_item(id,test_number,sort_order,prompt_source,prompt_text,vocab_word(id,number,english_word,correct_answer,example_sentence),vocab_word_variant(id,word,meaning,relation_type))')
    .eq('id', test).eq('week_id', week).eq('is_active', true).single()
  const items = data?.vocab_test_item ?? []
  if (error || !items.length || items.length !== data?.item_count ||
      items.map(i => i.id).sort().join(',') !== form.get('itemIds')) {
    throw Error('단어시험 구성이 변경되었습니다. 새로고침해 주세요.')
  }
  const { gradingWords, options } = prepareVocabPhoto(items as unknown as VocabTestItemForGrading[])
  if (gradingWords.length !== items.length || options.correctAnswers?.size !== items.length)
    throw Error('시험 문항을 확인하지 못했어요.')

  const answers = items.map((item, index) => {
    const values = form.getAll('answer-' + item.id)
    const value = values[0]
    if (values.length !== 1 || typeof value !== 'string' || value.length > 200)
      throw Error('문항별 답안을 확인해 주세요.')
    return { number: item.test_number, english_word: gradingWords[index].english_word, student_answer: value.trim() }
  })
  const filled = answers.filter(a => a.student_answer)
  if (!filled.length) throw Error('답안을 입력해 주세요.')
  const rules = await db.from('prompts').select('content').eq('key','vocab_grading_rules').maybeSingle()
  if (rules.error) throw Error('채점 기준을 확인하지 못했어요.')
  const results = await gradeVocabResponses(filled, { ...options, customRules: rules.data?.content ?? undefined })
    .catch(() => { throw Error('채점을 완료하지 못했어요. 답안을 유지했으니 다시 시도해 주세요.') })
  const verdicts = new Map(results.map(row => [row.number, row.is_correct]))
  if (results.length !== filled.length || filled.some(a => typeof verdicts.get(a.number) !== 'boolean'))
    throw Error('모든 문항을 채점하지 못했어요. 다시 시도해 주세요.')

  const marked = items.map((item, index) => ({
    id: item.id, number: item.test_number, answer: answers[index].student_answer,
    missed: verdicts.get(item.test_number) !== true,
  }))
  // The composite primary key also protects simultaneous submissions on different instances.
  const saved = await db.from('course_vocab_check').insert({
    test_id: test, student_id: student, marked_items: marked,
    online_rounds: [paperResult(sourceWords(items as unknown as SourceItem[]), marked)],
    updated_at: new Date().toISOString(),
  })
  if (saved.error?.code === '23505') throw Error(submitted)
  if (saved.error) throw Error('결과 저장을 확인하지 못했어요. 시험 화면에서 제출 상태를 확인해 주세요.')
  if(marked.some(item=>item.missed)){
    notifyVocabRetry(test,student)
    return '채점이 끝났어요. 틀린 단어만 다시 풀어 주세요.'
  }
  return '모두 맞혔어요. 단어시험을 통과했습니다.'
}
