import { courseBoard } from '@/app/api/homepage/board/server'

export async function GET() {
  return courseBoard()
}
