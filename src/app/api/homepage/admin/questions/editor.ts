import 'server-only'
import { createClient } from '@/lib/supabase/server'

export const privateHeaders = { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options':'nosniff' }
export function reject(status:number) {
  return new Response(status === 404 ? '질문 또는 첨부 사진을 찾을 수 없습니다.' : '요청을 처리할 수 없습니다.', {
    status, headers: { ...privateHeaders, 'Content-Type':'text/plain; charset=utf-8' },
  })
}

// Authenticate as the editor first. Use their RLS-filtered query to select the
// question, never a filename submitted by the browser.
export async function editorQuestion(id:string) {
  if (!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(id)) return null
  const db = await createClient()
  const { data:{user}, error: authError } = await db.auth.getUser()
  if (!user || authError) return null
  const editor = await db.from('homepage_editor').select('auth_id').eq('auth_id',user.id).maybeSingle()
  if (editor.error) throw editor.error
  if (!editor.data) return null
  const {data,error} = await db.from('homepage_question')
    .select('id,photo,photo_expires_at').eq('id',id).maybeSingle()
  if (error) throw error
  return data
}
