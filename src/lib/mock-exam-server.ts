import type { OperationalArea } from './operational-alerts'
import { checkAccessLookup } from './access-lookup'
import type { SupabaseServerClient } from '@/lib/api'

export async function assertMockExamOwner(
  supabase: SupabaseServerClient,
  id: string,
  teacherId: string, area?: OperationalArea,
) {
  const { data, error } = await supabase
    .from('mock_exam')
    .select('id')
    .eq('id', id)
    .eq('teacher_id', teacherId)
    .single()
  checkAccessLookup(area, error)
  return !!data
}

export async function assertMockExamStudentAllowed(
  supabase: SupabaseServerClient,
  studentId: string,
  teacherId: string,
  classId: string | null,
  examDate: string | null, area?: OperationalArea,
) {
  const { data: student, error: studentError } = await supabase
    .from('student')
    .select('id')
    .eq('id', studentId)
    .eq('teacher_id', teacherId)
    .single()
  checkAccessLookup(area, studentError)
  if (!student) return false

  if (!classId) return true

  const effectiveDate = examDate ?? new Date().toISOString().slice(0, 10)
  const { data: enrollment, error: enrollmentError } = await supabase
    .from('class_student')
    .select('student_id')
    .eq('class_id', classId)
    .eq('student_id', studentId)
    .lte('joined_at', effectiveDate)
    .or(`left_at.is.null,left_at.gt.${effectiveDate}`)
    .maybeSingle()

  checkAccessLookup(area, enrollmentError)
  return !!enrollment
}
