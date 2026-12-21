import { assertWeekOwner, err, getAuth, getTeacherId, ok } from '@/lib/api'
import { drainWeekQuestionConcepts } from '@/lib/question-concept-service'

export const maxDuration = 300

export async function POST(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { supabase, user } = await getAuth()
  if (!user) return err('인증 필요', 401)
  const { id } = await params
  const teacherId = await getTeacherId(supabase, user.id)
  if (!teacherId || !await assertWeekOwner(supabase, id, teacherId)) return err('접근 권한 없음', 403)
  try { return ok(await drainWeekQuestionConcepts(supabase, id)) }
  catch { return err('세부 복습 분석을 완료하지 못했습니다. 기존 유형 안내는 유지됩니다.', 500) }
}
