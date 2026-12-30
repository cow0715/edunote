import { owner, providers, reject, kindSchema } from '@/lib/materials/catalog.server'
import { z } from 'zod'
export async function GET(request: Request, { params }: { params: Promise<{ kind: string; id: string }> }) {
  const teacherId = await owner()
  if (!teacherId) return reject(403, 'forbidden', '승인된 강사만 이용할 수 있습니다.')
  const { kind, id } = await params
  const versionId = new URL(request.url).searchParams.get('versionId')
  if (
    !kindSchema.safeParse(kind).success ||
    !z.string().uuid().safeParse(id).success ||
    !versionId ||
    !z.string().uuid().safeParse(versionId).success
  )
    return reject(400, 'invalid_ref', '자료와 판본을 확인해 주세요.')
  const provider = providers.find((p) => p.kind === kind)
  if (!provider) return reject(503, 'unavailable', '자료 연결을 확인해 주세요.')
  try {
    const detail = await provider.detail(teacherId, id, versionId)
    if (!detail) return reject(404, 'not_found', '자료를 찾지 못했습니다.')
    return Response.json(detail, { headers: { 'Cache-Control': 'private, no-store' } })
  } catch {
    return reject(503, 'unavailable', '자료를 불러오지 못했습니다.')
  }
}
