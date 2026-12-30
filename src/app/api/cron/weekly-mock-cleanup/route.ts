import { timingSafeEqual } from 'node:crypto'
import { createServiceClient } from '@/lib/supabase/service'

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET
  const expected = Buffer.from('Bearer ' + secret)
  const actual = Buffer.from(request.headers.get('authorization') ?? '')
  if (!secret?.trim() || actual.length !== expected.length || !timingSafeEqual(actual, expected))
    return Response.json({ error: '인증 실패' }, { status: 401 })
  const db = createServiceClient()
  const { data, error } = await db.rpc('claim_expired_weekly_mocks')
  if (error || !data) return Response.json({ error: '정리 대상 조회 실패' }, { status: 503 })
  const claims = data as { id: string; teacher_id: string }[]
  if (!claims.length) return Response.json({ processed: 0 })
  // Use only known object keys. Storage errors leave the claim available for a later retry.
  const paths = claims.map(({ id, teacher_id }) => teacher_id + '/' + id + '.zip')
  const removed = await db.storage.from('weekly-mock-ex2').remove(paths)
  if (removed.error) return Response.json({ error: '임시 파일 정리 실패' }, { status: 503 })
  const finished = await db
    .from('weekly_mock_work')
    .delete()
    .eq('stage', 'deleting')
    .in(
      'id',
      claims.map((w) => w.id),
    )
  if (finished.error) return Response.json({ error: '정리 이력 갱신 실패' }, { status: 503 })
  return Response.json({ processed: claims.length })
}
