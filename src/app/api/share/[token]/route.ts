import { loadReport } from './report'

export async function GET(request: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params
  const url = new URL(request.url)
  const periodId = url.searchParams.get('periodId')
  // 기록 탭의 "전체 기간" 토글 — 기간 필터를 걷고 그 반의 모든 회차를 준다
  const allScope = url.searchParams.get('scope') === 'all'

  return loadReport(token,periodId,allScope)
}
