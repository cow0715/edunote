import { ChevronRight } from 'lucide-react'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/server'

export default async function SettingsLayout({ children }: { children: React.ReactNode }) {
  if (process.env.HOMEPAGE_ENABLED === 'false') return children
  const db = await createClient()
  const { data } = await db.from('homepage_editor').select('auth_id').maybeSingle()
  if (!data) return children
  return (
    <>
      <nav aria-label="홈페이지 설정" className="mx-auto mb-3 flex max-w-6xl justify-end">
        <Link className="inline-flex min-h-11 items-center rounded-control bg-muted px-4 text-sm font-semibold" href="/homepage">
          홈페이지 관리<ChevronRight aria-hidden className="size-4"/>
        </Link>
      </nav>
      {children}
    </>
  )
}
