import { expect, it, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import SettingsPage from '@/app/(admin)/settings/page'
import { redirect } from 'next/navigation'
vi.mock('next/navigation', () => ({redirect:vi.fn()}))
it('returns old settings links to the dashboard', () => {
  SettingsPage()
  expect(redirect).toHaveBeenCalledWith('/dashboard')
})
it.each(['sidebar','mobile-nav'])('uses the shared teacher menu in %s', file => {
  const src = readFileSync('src/components/layout/'+file+'.tsx','utf8')
  expect(src).toContain('<AdminMenu ')
})
it('keeps the shared teacher menu focused on the current tools', () => {
  const src = readFileSync('src/components/layout/admin-menu.tsx','utf8')
  expect(src).toContain("href: '/homepage'")
  expect(src).toContain("href: '/settings/costs'")
  expect(src).not.toContain("href: '/settings'")
  expect(src).not.toContain("href: '/settings/approvals'")
})
