import type { NextRequest } from 'next/server'
import { changeQuestion } from '../change'

export async function DELETE(req:NextRequest, {params}:{params:Promise<{id:string}>}) {
  return changeQuestion(req, (await params).id, 'delete')
}
