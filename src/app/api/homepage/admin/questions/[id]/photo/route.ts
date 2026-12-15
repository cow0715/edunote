import { createServiceClient } from '@/lib/supabase/service'
import { editorQuestion, privateHeaders, reject } from '../../editor'

export async function GET(_req:Request, {params}:{params:Promise<{id:string}>}) {
  try {
    const q=await editorQuestion((await params).id)
    if (!q?.photo || !/^[0-9a-f-]{36}\.webp$/.test(q.photo) || !(Date.parse(q.photo_expires_at)>Date.now())) {
      return reject(404)
    }
    // Stream through EduNote to avoid issuing a reusable URL to a private file.
    const {data,error}=await createServiceClient().storage.from('homepage-inquiries').download(q.photo)
    if (error || !data) return reject(503)
    if (Date.parse(q.photo_expires_at)<=Date.now()) return reject(404)
    return new Response(data,{headers:{...privateHeaders,'Content-Type':'image/webp','Referrer-Policy':'no-referrer'}})
  } catch {
    return reject(503)
  }
}
