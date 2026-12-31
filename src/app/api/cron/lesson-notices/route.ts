import {runLessonNotices} from '@/lib/lesson-notices'

export const maxDuration=300

export async function GET(request:Request){
  const secret=process.env.CRON_SECRET
  if(!secret||request.headers.get('authorization')!=='Bearer '+secret)return new Response(null,{status:401})
  await runLessonNotices()
  return new Response(null,{status:204})
}
