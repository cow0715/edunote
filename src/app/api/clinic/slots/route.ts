import { getAuth, getTeacherId, err, ok } from '@/lib/api'
import { z } from 'zod'
import type { ClinicWeekday } from '@/lib/types'

const WEEKDAYS: ClinicWeekday[] = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun']

const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/)
const payload = z.object({
  use_common: z.boolean().default(false),
  class_id: z.string().uuid().nullable().optional(),
  slots: z.array(z.object({
    weekday: z.enum(WEEKDAYS),
    starts_at: time,
    ends_at: time,
    is_active: z.boolean(),
  })).length(7),
})

export async function POST(request: Request) {
  const { supabase, user } = await getAuth()
  if (!user) return err('인증 필요', 401)
  const teacherId = await getTeacherId(supabase, user.id)
  if (!teacherId) return err('강사 정보 없음', 404)

  const parsed = payload.safeParse(await request.json().catch(() => null))
  if (!parsed.success) return err('반과 요일별 시간을 확인해 주세요.')
  const { class_id = null, slots, use_common } = parsed.data
  if (new Set(slots.map(row=>row.weekday)).size !== 7) return err('요일이 중복됩니다.')
  if (slots.some(row=>row.ends_at <= row.starts_at)) return err('종료 시간은 시작 시간보다 늦어야 합니다.')
  if (use_common && !class_id) return err('반을 선택해 주세요.')
  if (class_id) {
    const { data, error } = await supabase.from('class').select('id').eq('teacher_id',teacherId)
      .eq('id',class_id).is('archived_at',null).maybeSingle()
    if (error) return err(error.message,500)
    if (!data) return err('운영 중인 반을 선택해 주세요.',403)
  }
  const rows = slots.map(row => ({ ...row, teacher_id:teacherId, class_id, use_common, is_active: !use_common && row.is_active }))
  const { data, error } = await supabase.from('clinic_slot')
    .upsert(rows, { onConflict: 'teacher_id,class_id,weekday' }).select('*')
  if (error) return err(error.message,500)
  return ok({ slots:data ?? [] })
}

export const PATCH = POST
