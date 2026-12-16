import type { ReactNode } from 'react'

export default function CourseLayout({children, study}: {children: ReactNode; study: ReactNode}) {
  return <>{children}{study}</>
}
