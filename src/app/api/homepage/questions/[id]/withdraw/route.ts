import type { NextRequest } from 'next/server'
import { changeQuestion } from '../../change'

export async function POST(req:NextRequest, {params}:{params:Promise<{id:string}>}) {
  return changeQuestion(req, (await params).id, 'withdraw')
}
