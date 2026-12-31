import { enrolledForLesson } from '@/lib/course-week-access'
import { enrollmentStarts } from '@/lib/course-access'
import { createServiceClient } from '@/lib/supabase/service'

// A signed-out student also returns through this link when opening a new test.
export async function vocabNoticeTarget(studentId: string, target?: string) {
  const starts = await enrollmentStarts(studentId)
  if (!starts.size) return
  const today = new Intl.DateTimeFormat('sv-SE', {timeZone:'Asia/Seoul'}).format(new Date())
  let query = createServiceClient().from('vocab_test')
    .select('id,is_active,week!inner(class_id,start_date),vocab_test_item!inner(id),course_vocab_check(student_id)')
    .in('week.class_id', [...starts.keys()])
    .lte('week.start_date', today)
    .eq('course_vocab_check.student_id', studentId)
    .limit(1, {referencedTable:'vocab_test_item'})
  if (target) query = query.eq('id', target)
  else query = query.not('course_vocab_check', 'is', null)
  const {data, error} = await query
  if (error) throw error
  const tests = data as unknown as {
    id:string; is_active:boolean; week:{class_id:string; start_date:string}
    vocab_test_item:{id:string}[]; course_vocab_check:{student_id:string}[]
  }[]
  return tests.filter(test =>
    enrolledForLesson(test.week, starts) && test.week.start_date <= today &&
    test.vocab_test_item.length && ((target && test.is_active) || test.course_vocab_check.length)
  ).sort((a,b) => b.week.start_date.localeCompare(a.week.start_date))[0]?.id
}
