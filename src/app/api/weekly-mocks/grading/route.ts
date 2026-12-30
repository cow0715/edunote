import { gradingState, submitGrading } from '@/lib/materials/grading.server'

export async function GET(request: Request) {
  return gradingState(new URL(request.url).searchParams.get('id') ?? '')
}

export async function POST(request: Request) {
  return submitGrading(await request.json().catch(() => null))
}
