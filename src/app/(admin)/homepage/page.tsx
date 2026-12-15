import { notFound } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { HomepageAdmin } from '@/components/homepage/studio/admin'

export default async function HomepageAdminPage() {
  if (process.env.HOMEPAGE_ENABLED === 'false') notFound()
  const db = await createClient()
  const { data } = await db.from('homepage_editor').select('auth_id').maybeSingle()
  if (!data) notFound()
  return <HomepageAdmin />
}
