import type { NextRequest } from 'next/server'
import { changeQuestionState } from '@/lib/services/question-state'
import { editorQuestion, privateHeaders, reject } from '../editor'

export async function DELETE(req:NextRequest, {params}:{params:Promise<{id:string}>}) {
  if (req.headers.get('origin')!==req.nextUrl.origin || req.headers.get('x-homepage')!=='inbox') return reject(403)
  try {
    const {id}=await params
    if (!await editorQuestion(id)) return reject(404)
    const changed=await changeQuestionState(id,{action:'editor-delete'})
    return changed ? new Response(null,{status:202,headers:privateHeaders}) : reject(404)
  } catch {
    return reject(503)
  }
}
