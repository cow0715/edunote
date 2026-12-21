import { courseBoardAsset } from '@/app/api/homepage/board/server'
import { boardReader } from '@/lib/parent-access'

export async function GET(_request: Request, context: {
  params: Promise<{ token: string; id: string; asset: string }>
}) {
  const { token, id, asset } = await context.params
  return courseBoardAsset(id, asset, { token, canReadReport: boardReader(_request) })
}
