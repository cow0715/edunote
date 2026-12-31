import { watchCron } from '@/lib/schedule-health'
import { timingSafeEqual } from 'node:crypto'
import { createServiceClient } from '@/lib/supabase/service'

type Task = {id:string; photo:string|null}
const noStore = { 'Cache-Control':'no-store' }
const done = (status:number) => new Response(null,{status,headers:noStore})

export const GET = watchCron('maintenance', run)

async function run(req:Request) {
  // Enabling the board must never start a destructive process by itself.
  if (process.env.HOMEPAGE_ASK_PURGE_ENABLED!=='true') return done(204)
  const secret=process.env.CRON_SECRET
  const expected=Buffer.from('Bearer '+(secret??''))
  const given=Buffer.from(req.headers.get('authorization')??'')
  if (!secret || given.length!==expected.length || !timingSafeEqual(given,expected)) return done(401)

  try {
    const db=createServiceClient()
    const {data,error}=await db.rpc('homepage_purge_due',{p_limit:100})
    if (error || !Array.isArray(data)) return done(503)
    const tasks:Task[]=data
    const orphans=await db.rpc('homepage_orphan_photos')
    const names=[...new Set([
      ...tasks.map(t=>t.photo),
      ...(orphans.error ? [] : (orphans.data??[]).map((row:{photo:string})=>row.photo)),
    ].filter((photo):photo is string=>photo!==null))]
    if (names.some(name=>!/^[0-9a-f-]{36}\.webp$/.test(name))) return done(503)

    // Storage and Postgres do not share a transaction. Leave failed work pending.
    let removed=true
    if(names.length){
      const result=await db.storage.from('homepage-inquiries').remove(names)
      removed=!result.error
    }
    let failed=!!orphans.error || !removed
    for(let i=0;i<tasks.length;i+=8){
      const results=await Promise.allSettled(tasks.slice(i,i+8).map(async task=>{
        if (task.photo && !removed) return
        const result=await db.rpc('homepage_purge_finish',{p_id:task.id,p_photo:task.photo})
        if(result.error || result.data!==true) throw new Error('정리 결과 확인 실패')
      }))
      if(results.some(result=>result.status==='rejected')) failed=true
    }
    return done(failed?503:204)
  } catch {
    return done(503)
  }
}
