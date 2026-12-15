import Link from 'next/link'
import { createClient } from '@/lib/supabase/server'

export default async function SettingsLayout({ children }: { children: React.ReactNode }) {
  if (process.env.HOMEPAGE_ENABLED === 'false') return children
  const db = await createClient()
  const { data } = await db.from('homepage_editor').select('auth_id').maybeSingle()
  if (!data) return children
  return (
    <>
      <nav aria-label="홈페이지 설정" className="mx-6 mt-4">
        <Link className="inline-flex min-h-11 items-center rounded-xl border px-4 text-sm font-semibold" href="/homepage">
          홈페이지 관리 →
        </Link>
      </nav>
      {children}
    </>
  )
}
