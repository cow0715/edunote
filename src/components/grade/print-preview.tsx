import type { ReactNode } from 'react'

/** Keep the A4 page at print scale without moving actions outside the viewport. */
export function PrintPreview({ children }: { children: ReactNode }) {
  return (
    <div role="region" aria-label="A4 인쇄 미리보기" tabIndex={0}
      className="print-surface max-w-full overflow-x-auto overscroll-x-contain text-foreground focus-visible:outline-2 focus-visible:outline-ring print:overflow-visible">
      {children}
    </div>
  )
}
