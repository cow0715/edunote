import { redirect } from 'next/navigation'

export default async function WeekOperations({ params, searchParams }: {
  params: Promise<{ classId: string; weekId: string }>
  searchParams: Promise<{ tab?: string }>
}) {
  const { classId, weekId } = await params
  const { tab } = await searchParams
  const base = '/dashboard/' + encodeURIComponent(classId)
  if (tab === 'account') redirect(base + '?panel=account')
  const panel = tab === 'mock' || tab === 'vocab' ? tab : 'work'
  redirect(base + '/weeks/' + encodeURIComponent(weekId) + '?tab=' + panel)
}
