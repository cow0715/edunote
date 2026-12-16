import { courseBoard } from '@/app/api/homepage/board/server'
import { canReadReport } from '@/lib/parent-access'

export async function GET(_request: Request, context: { params: Promise<{ token: string }> }) {
  const { token } = await context.params
  return courseBoard({ token, canReadReport })
}
