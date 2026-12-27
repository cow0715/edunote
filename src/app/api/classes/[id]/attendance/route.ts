import { after } from 'next/server'
import { refreshAttendanceReceipts } from '@/lib/attendance-receipts'
import { scheduleAttendance } from '@/lib/attendance-delivery'
import { createServiceClient } from '@/lib/supabase/service'
import { getAuth, getTeacherId, assertClassOwner, err, ok } from '@/lib/api'

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { supabase, user } = await getAuth()
  if (!user) return err('인증 필요', 401)
  const { id: classId } = await params
  const teacherId = await getTeacherId(supabase, user.id)
  if (!teacherId) return err('강사 정보 없음', 404)
  if (!await assertClassOwner(supabase, classId, teacherId)) return err('접근 권한 없음', 403)
  const url = new URL(request.url)
  const date = url.searchParams.get('date')
  let query = supabase.from('attendance').select('*').eq('class_id', classId).order('date', { ascending: false })
  if (date) query = query.eq('date', date)
  const { data, error } = await query
  if (error) return err(error.message, 500)
  if(date&&data?.some(row=>['accepted','unknown'].includes(row.qr_notice)))after(refreshAttendanceReceipts)
  return ok(data ?? [])
}

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { supabase, user } = await getAuth()
  if (!user) return err('인증 필요', 401)
  const { id: classId } = await params
  const teacherId = await getTeacherId(supabase, user.id)
  if (!teacherId) return err('강사 정보 없음', 404)
  if (!await assertClassOwner(supabase, classId, teacherId)) return err('접근 권한 없음', 403)
  const body: { date: string; records: { student_id: string; arrivalTime?:string; notify?:boolean; status: 'present' | 'late' | 'absent'; note?: string | null }[] } = await request.json()
  if (!body.date || !Array.isArray(body.records)) return err('잘못된 요청', 400)
  const {data,error}=await createServiceClient().rpc('edit_class_attendance',{p_class:classId,p_date:body.date,p_rows:body.records})
  if(error)return err('출결이 변경되었거나 저장할 수 없어요. 새로고침 후 확인해 주세요.',409)
  scheduleAttendance(data)
  return ok({ok:true})
}
