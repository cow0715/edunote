'use client'

import { Button } from '@/components/ui/button'

export function PrintButton() {
  return <Button variant="action" type="button" onClick={() => window.print()}>인쇄</Button>
}
