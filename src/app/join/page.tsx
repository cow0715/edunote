import {redirect} from 'next/navigation'
import {directPortalEnabled} from '@/lib/direct-portal'
import { JoinScreen } from '@/components/course/join-screen'
import { portalRequest } from '@/lib/portal-request'
import { joinAction, type JoinQuery, siteOrigin } from '@/lib/portal-urls'

export const metadata = { title: '계정 연결 | 추지혜영어', referrer: 'no-referrer' as const, robots: { index: false, follow: false } }

export default async function Join({ searchParams }: { searchParams: Promise<JoinQuery> }) {
  const q = await searchParams
  const { site, origin } = await portalRequest()
  const parent = q.role === 'parent' || site === 'parent'
  if(directPortalEnabled&&(site==='student'||site==='parent'))redirect('/login')
  const action = joinAction(q, site)
  const generic = !q.invite && !q.share && !q.guardian
  const alternateHref = generic
    ? (siteOrigin(parent ? 'student' : 'parent', origin) ?? '') + (parent ? '/join' : '/join?role=parent')
    : undefined

  return <JoinScreen parent={parent} action={action ? action + '&reviewed=1' : null} alternateHref={alternateHref} />
}
