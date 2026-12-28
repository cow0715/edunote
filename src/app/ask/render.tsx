import { ViewStatus } from '@/components/ui/view-status'
import { headers } from 'next/headers'
import { Suspense } from 'react'
import { connection } from 'next/server'
import { askPrivacy } from '@/app/api/homepage/privacy'
import { Questions } from './questions'

export async function renderAsk(view?: 'write' | 'mine') {
  await connection()
  const host = (await headers()).get('host') ?? ''
  const canonicalLogin = process.env.NODE_ENV === 'development' && /^edunote[.]localhost(?::[0-9]+)?$/.test(host)
  return <Suspense fallback={<ViewStatus loading role="status" className="p-8">불러오는 중…</ViewStatus>}>
    <Questions privacy={askPrivacy()} initialView={view} canonical={!!view || canonicalLogin} canonicalLogin={canonicalLogin} />
  </Suspense>
}
