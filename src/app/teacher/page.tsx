import { headers } from 'next/headers'
import { SeasonSite } from './season'
import { createClient } from '@supabase/supabase-js'
import { readPublic } from '@/components/homepage/studio/model'
import { getAskStatus } from './ask-status/policy'
import { DemoSite } from './demo-site'
import { TeacherSite } from './teacher-site'

export const dynamic = 'force-dynamic'

export default async function TeacherHome({ searchParams }: { searchParams: Promise<{ source?: string }> }) {
  const askStatus = getAskStatus()
  if (process.env.NODE_ENV === 'development' && (await searchParams).source !== 'published') {
    if ((await searchParams).source !== 'demo') {
      const host = (await headers()).get('host') ?? ''
      const port = /^edunote[.]localhost(:[0-9]+)?$/.exec(host)?.[1]
      return <SeasonSite liveLinks studentUrl={'http://student.edunote.localhost' + (port ?? ':3087')} />
    }
    return <DemoSite askStatus={askStatus} />
  }
  if (process.env.HOMEPAGE_ENABLED === 'true') {
    const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
      auth: { persistSession: false, autoRefreshToken: false },
    })
    const published = await readPublic(db)
    if (published) {
      const { data, error } = await db.rpc('homepage_answers')
      return <TeacherSite askStatus={askStatus} doc={published} answers={data ?? []} qaError={!!error} />
    }
  }
  return <p>강의 안내를 준비하고 있습니다.</p>
}
