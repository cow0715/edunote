import { describe, expect, it } from 'vitest'
import { remapTeacherRows, stageBody, summarizePages, forEachConcurrent } from '../../scripts/copy-production-via-api.mjs'

describe('API copy transport', () => {
  it('bounds simultaneous transfers and waits for every file to finish', async () => {
    let active = 0, maximum = 0
    const finished: number[] = []
    await forEachConcurrent(Array.from({ length: 13 }, (_, i) => i), async (id: number) => {
      active++; maximum = Math.max(maximum, active)
      await Promise.resolve()
      finished.push(id); active--
    })
    expect(maximum).toBe(4)
    expect(finished.sort((a, b) => a - b)).toEqual(Array.from({ length: 13 }, (_, i) => i))
    expect(active).toBe(0)
  })
  it('reconstructs multiline page backups without confusing brackets inside strings', () => {
    expect(summarizePages('[{"note":"] [ \\\"", "nested":[1]},\n{"id":9223372036854775806}]\n[]\n[{"id":3}]\n')).toEqual({ rows: 3, batches: 3 })
    expect(() => summarizePages('[{"id":1}')).toThrow('Incomplete')
  })
  it('preserves bigint literals while wrapping rows for staging', () => {
    const raw = '[{"id":9223372036854775806,"note":"O\'Brien"}]'
    const body = stageBody({ kind: 'source' }, raw)
    expect(body).toContain('9223372036854775806')
    expect(body).toContain('"payload":' + raw)
    expect(JSON.parse(body).kind).toBe('source')
  })

  it('rejects non-array transfer payloads', () => {
    expect(() => stageBody({}, '{"id":1}')).toThrow('array')
  })

  it('preserves business identifiers and links only auth_id to the existing development login', () => {
    const rows = remapTeacherRows('[{"id":"teacher","auth_id":"production-user","name":"Teacher"}]', [{ source: 'production-user', target: 'development-user' }])
    expect(JSON.parse(rows)).toEqual([{ id: 'teacher', auth_id: 'development-user', name: 'Teacher' }])
    expect(() => remapTeacherRows('[{"auth_id":"unmatched"}]', [])).toThrow('mapping')
  })
})
