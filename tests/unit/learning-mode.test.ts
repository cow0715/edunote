import { expect, it } from 'vitest'
import { legacyOnly } from '@/lib/learning-mode'

it('keeps existing links only for verified school-only enrollment histories', () => {
  const school = { class: { learning_mode: 'legacy' } }
  const csat = { class: { learning_mode: 'csat' } }
  expect(legacyOnly([school, school])).toBe(true)
  for (const rows of [[], [csat], [school, csat], [school, { class: null }], [{ class: {} }]]) {
    expect(legacyOnly(rows)).toBe(false)
  }
})
