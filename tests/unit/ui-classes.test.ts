import { expect, it } from 'vitest'
import { cn } from '@/lib/utils'

it('merges theme sizes without dropping color or responsive overrides', () => {
  expect(cn('rounded-panel', 'rounded-none sm:rounded-panel')).toBe('rounded-none sm:rounded-panel')
  expect(cn('rounded-xl', 'rounded-control')).toBe('rounded-control')
  expect(cn('text-sm text-foreground', 'text-page')).toBe('text-foreground text-page')
})
