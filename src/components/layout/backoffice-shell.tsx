import { Sidebar } from '@/components/layout/sidebar'
import { MobileNav } from '@/components/layout/mobile-nav'
import { ThemeToggle } from '@/components/layout/theme-toggle'

import type { ReactNode } from 'react'

export function BackofficeShell({children}:{children:ReactNode}) {
  return (
    <div className="flex h-screen flex-col bg-background print:block print:h-auto print:bg-white md:flex-row">
      <div className="print:hidden">
        <Sidebar />
        <MobileNav />
      </div>
      <main className="flex-1 overflow-auto print:block print:overflow-visible">
        <div className="p-4 print:p-0 md:p-6 md:pb-24">{children}</div>
      </main>
      <div className="fixed right-6 bottom-6 z-30 hidden md:block print:hidden">
        <ThemeToggle />
      </div>
    </div>
  )
}
