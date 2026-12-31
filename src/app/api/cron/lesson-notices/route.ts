import {runLessonNotices} from '@/lib/lesson-notices'
import {createServiceClient} from '@/lib/supabase/service'
import {hasCronCredential} from '@/lib/schedule-health'

export const maxDuration=300

async function run(){
  const db=createServiceClient()
  let claimed=0
  let outcome='failed'
  try{
    const count=await runLessonNotices()
    if(count!==undefined){claimed=count;outcome='ok'}
  }catch{ /* Never replay an uncertain submission. */ }
  const {error}=await db.from('lesson_runner_state').upsert({singleton:true,finished_at:new Date().toISOString(),claimed,outcome})
  return new Response(null,{status:error||outcome!=='ok'?503:204})
}

export async function GET(request:Request){
  if(!hasCronCredential(request)||process.env.VERCEL_ENV!=='production')return new Response(null,{status:401})
  return run()
}

export async function POST(request:Request){
  const ticket=/^Bearer tick\.([a-f0-9]{64})$/.exec(request.headers.get('authorization')??'')
  if(!ticket||process.env.VERCEL_ENV!=='production')return new Response(null,{status:401})
  const result=await createServiceClient().rpc('claim_lesson_delivery_tick',{p_ticket:ticket[1]})
  if(result.error||result.data!==true)return new Response(null,{status:401})
  return run()
}
