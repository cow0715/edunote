import { listMaterials, owner, parseList, reject } from '@/lib/materials/catalog.server'
export async function GET(request: Request) {
  const teacherId = await owner()
  if (!teacherId) return reject(403, 'forbidden', '승인된 강사만 이용할 수 있습니다.')
  const input = parseList(new URL(request.url))
  if (!input) return reject(400, 'invalid_query', '검색 조건과 페이지를 확인해 주세요.')
  try {
    return Response.json(await listMaterials({ teacherId, ...input }), {
      headers: { 'Cache-Control': 'private, no-store' },
    })
  } catch {
    return reject(503, 'unavailable', '자료 목록을 불러오지 못했습니다.')
  }
}
