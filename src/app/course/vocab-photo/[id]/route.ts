import { exam, isOpen, paper } from '../../online/service'
import { studentAccount, canStartExam } from '@/lib/course-access'
import { createServiceClient } from '@/lib/supabase/service'
import { readVocabPhoto } from '@/lib/llm/vocab'
import { prepareVocabPhoto, readPaperAnswers, type VocabTestItemForGrading } from '@/lib/vocab-photo'

export const maxDuration = 300

// Bound repeated model calls per student on each server instance.
const attempts = new Map<string, number[]>()
function reserve(student: string) {
  const cutoff = Date.now() - 5 * 60_000
  for (const [id, times] of attempts) {
    if (times[times.length - 1] <= cutoff) attempts.delete(id)
  }
  const recent = (attempts.get(student) ?? []).filter(t => t > cutoff)
  if (recent.length >= 5) return false
  attempts.set(student, [...recent, Date.now()])
  return true
}

const fail = (error: string, status: number) => Response.json({ error }, { status })

// Preview only. The existing vocabCheck action validates and commits the reviewed answers.
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const student = await studentAccount()
  if (!student) return fail('학생 계정으로 로그인해 주세요.', 401)
  const { id } = await params
  const test = await exam(id, student).catch(() => null)
  if (!test || !isOpen(test) || !await canStartExam(student, test.week.class_id, test.week.start_date, test.week.id, 'vocab')
      || await paper(id, true)) return fail('지금은 이 시험을 사진으로 인식할 수 없어요.', 403)

  const db = createServiceClient()
  const check = await db.from('course_vocab_check').select('test_id')
    .eq('test_id', id).eq('student_id', student).maybeSingle()
  if (check.error || check.data) return fail('제출 상태를 다시 확인해 주세요.', 409)

  if (request.headers.get('content-type') !== 'image/jpeg' || Number(request.headers.get('content-length')) > 4_000_000)
    return fail('4MB 이하의 사진을 선택해 주세요.', 400)
  const photo = Buffer.from(await request.arrayBuffer())
  if (photo.length > 4_000_000 || photo[0] !== 255 || photo[1] !== 216 || photo[2] !== 255)
    return fail('사진을 읽을 수 없어요. 다시 촬영해 주세요.', 400)

  const questions = await db.from('vocab_test_item')
      .select('id, test_number, sort_order, prompt_source, prompt_text, vocab_word(id, number, english_word, correct_answer, example_sentence), vocab_word_variant(id, word, meaning, relation_type)')
      .eq('vocab_test_id', id).order('sort_order')
  const items = questions.data
  if (questions.error || !items?.length || items.length !== test.item_count)
    return fail('시험 문항을 확인하지 못했어요.', 503)
  const { gradingWords, options } = prepareVocabPhoto(items as unknown as VocabTestItemForGrading[])
  if (gradingWords.length !== items.length) return fail('시험 문항이 누락됐어요.', 422)
  if (!reserve(student)) return fail('사진 인식 요청이 많아요. 5분 후 다시 시도해 주세요.', 429)

  try {
    const results = await readVocabPhoto(photo.toString('base64'), 'image/jpeg', {
      exampleItems: options.exampleItems, expectedItems: options.expectedItems,
    })
    const answers = readPaperAnswers(items, results)
    if (answers) return Response.json({ answers, itemIds: items.map(item => item.id).sort().join(',') })
  } catch {
    return fail('사진 인식에 실패했어요. 다시 시도하거나 직접 입력해 주세요.', 422)
  }
  return fail('답안을 모두 확인하지 못했어요. 시험지 전체를 다시 촬영해 주세요.', 422)
}
