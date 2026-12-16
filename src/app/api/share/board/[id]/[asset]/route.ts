import { courseBoardAsset } from '@/app/api/homepage/board/server'

export async function GET(_request: Request, context: { params: Promise<{ id: string; asset: string }> }) {
  const { id, asset } = await context.params
  return courseBoardAsset(id, asset)
}
