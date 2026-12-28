import { err, getAuth, getTeacherId, ok } from '@/lib/api'
import type { ClinicEnrollment, ClinicSlot } from '@/lib/types'

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/
const DAY_KEYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'] as const

type StudentRow = {
  id: string
  name: string
  phone: string | null
  father_phone: string | null
  mother_phone: string | null
}

type EnrollmentRow = ClinicEnrollment & {
  student: StudentRow | StudentRow[] | null
}

function one<T>(value: T | T[] | null | undefined): T | null {
  return Array.isArray(value) ? value[0] ?? null : value ?? null
}

function todayStr() {
  return new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Seoul'}).format(new Date())
}

function weekdayFromDate(date: string) {
  if (!DATE_RE.test(date)) return null
  const d = new Date(`${date}T00:00:00`)
  if (Number.isNaN(d.getTime())) return null
  return DAY_KEYS[d.getDay()]
}

function formatTime(value: string) {
  return value.slice(0, 5)
}

export async function GET(request: Request) {
  const { supabase, user } = await getAuth()
  if (!user) return err('인증 필요', 401)

  const teacherId = await getTeacherId(supabase, user.id)
  if (!teacherId) return err('강사 정보 없음', 404)

  const params = new URL(request.url).searchParams
  const classId = params.get('class_id')
  const date = params.get('date') ?? todayStr()
  const weekday = weekdayFromDate(date)
  if (!weekday) return err('날짜 형식이 올바르지 않습니다')

  const { data: rawSlots, error: slotError } = await supabase
    .from('clinic_slot')
    .select('*, class!clinic_slot_class_owner!inner(name,archived_at)').is('class.archived_at',null)
    .eq('teacher_id', teacherId)
    .eq('weekday', weekday)
    .eq('is_active', true)
    .order('starts_at')

  if (slotError) return err(slotError.message, 500)
  const available=(rawSlots??[]).filter(slot=>!!slot.class_id)
  if (!classId) {
    return ok({ groups:available.map(slot=>({
      class_id:slot.class_id, name:one(slot.class)?.name,
      time:formatTime(slot.starts_at)+'–'+formatTime(slot.ends_at),
    })) })
  }
  const slots=available.filter(slot=>slot.class_id===classId)
  if (!slots?.length) {
    return ok({
      date,
      slot: null,
      slot_label: null,
      messages: [],
    })
  }

  const { data, error } = await supabase
    .from('clinic_enrollment')
    .select('*, student(id, name, phone, father_phone, mother_phone)')
    .eq('teacher_id', teacherId)
    .in('clinic_slot_id', slots.map(slot=>slot.id))
    .lte('start_date', date)
    .or(`end_date.is.null,end_date.gt.${date}`)

  if (error) return err(error.message, 500)

  // 관리 화면과 동일하게 현재 재원 여부를 확인한다. 종료되지 않은 과거
  // 클리닉 배정이 남아 있어도 퇴원/보관된 반의 학생에게 문자를 보내지 않는다.
  const { data: activeEnrollments, error: activeEnrollmentError } = await supabase
    .from('class_student')
    .select('student_id, class_id, class:class_id!inner(teacher_id, archived_at)')
    .eq('class.teacher_id', teacherId)
    .is('class.archived_at', null)
    .is('left_at', null).lte('joined_at',new Date().toISOString())

  if (activeEnrollmentError) return err(activeEnrollmentError.message, 500)
  const members = new Set((activeEnrollments ?? []).map(row=>row.class_id+':'+row.student_id))
  const activeStudentIds = new Set((activeEnrollments ?? []).map(row=>row.student_id))
  const byId = new Map((slots as ClinicSlot[]).map(slot=>[slot.id,slot]))
  const recipients = new Map<string, {student:StudentRow; times:Set<string>}>()
  const label = (slot:ClinicSlot)=>formatTime(slot.starts_at)+'–'+formatTime(slot.ends_at)
  for (const row of (data ?? []) as EnrollmentRow[]) {
    const slot = byId.get(row.clinic_slot_id)
    if (!slot || row.end_date===row.start_date || !activeStudentIds.has(row.student_id)) continue
    if (!slot.class_id || !members.has(slot.class_id+':'+row.student_id)) continue
    const student = one(row.student)
    if (!student) continue
    const entry = recipients.get(student.id) ?? {student,times:new Set<string>()}
    entry.times.add(label(slot))
    recipients.set(student.id,entry)
  }
  const messages = [...recipients.values()]
    .map(({student,times}) => {
      const slot_label = [...times].sort().join(' · ')
      return {
        slot_label,
        student_id: student.id,
        student_name: student.name,
        phone: student.phone,
        father_phone: student.father_phone,
        mother_phone: student.mother_phone,
        message: '',
      }
    })
    .sort((a, b) => a.student_name.localeCompare(b.student_name, 'ko'))

  const clinicSlot = slots[0] as ClinicSlot

  return ok({
    date,
    slot: {id:clinicSlot.id,starts_at:clinicSlot.starts_at,ends_at:clinicSlot.ends_at},
    slot_label: slots.length === 1 ? label(clinicSlot) : '시간표 '+slots.length+'개',
    messages,
  })
}
