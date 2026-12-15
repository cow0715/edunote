import type { NextRequest } from 'next/server'
import { createServiceClient } from '@/lib/supabase/service'
import { editorQuestion, privateHeaders, reject } from '../editor'

export async function DELETE(req:NextRequest, {params}:{params:Promise<{id:string}>}) {
  if (req.headers.get('origin')!==req.nextUrl.origin || req.headers.get('x-homepage')!=='inbox') return reject(403)
  try {
    const {id}=await params
    if (!await editorQuestion(id)) return reject(404)
    const {data,error}=await createServiceClient().rpc('homepage_delete_question',{p_id:id,p_owner:null})
    if (error) throw error
    return data===true ? new Response(null,{status:202,headers:privateHeaders}) : reject(404)
  } catch {
    return reject(503)
  }
}
