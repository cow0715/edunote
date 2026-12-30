import { expect, it, vi } from 'vitest'
import { BatchError, pending, processBatch, type BatchAdapter, type Approval } from '@/lib/weekly-mock-batch'
import type { MockPreview } from '@/lib/weekly-mock'

function inspect(name: string) {
  const number = Number(name)
  const preview: MockPreview = {
    number,
    form: 'A',
    title: 'Test',
    paper: '',
    commentary: '',
    externalId: null,
    total: 28,
    units: 10,
    items: [],
    warnings: [],
    fingerprint: name,
  }
  return { preview, sha256: 'zip-' + name }
}
function receipt(a: Approval) {
  return {
    material: {
      id: a.key,
      course: a.course,
      title: 'test',
      paper_no: Number(a.key),
      form: 'A',
      item_count: 12,
      fingerprint: a.sha256,
    },
  }
}
function adapter() {
  return {
    stage: vi.fn(async (s: { driveId: string }) => s.driveId),
    inspect: vi.fn(async (k: string) => ({ ...inspect(k), existing: k === '5' ? 'saved' : null })),
    confirm: vi.fn(async (a: Approval) => receipt(a)),
  } satisfies BatchAdapter<{ driveId: string }>
}
const sources = [1, 2, 3, 4, 5].map((n) => pending({ driveId: String(n) }))
it('isolates transport and validation failures and resumes from the successful step without approving', async () => {
  const api = adapter()
  api.stage.mockRejectedValueOnce(new Error('private path'))
  api.inspect
    .mockRejectedValueOnce(new BatchError('connection', true))
    .mockRejectedValueOnce(new BatchError('invalid', false))
  const result = await processBatch(sources, api, 'inspect')
  expect(result.map((r) => r.phase)).toEqual(['failed', 'failed', 'blocked', 'review', 'duplicate'])
  expect(result[0].failure?.message).not.toContain('private')
  api.stage.mockClear()
  api.inspect.mockClear()
  const retry = await processBatch(result, api, 'retryInspection')
  expect(api.stage.mock.calls).toEqual([[{ driveId: '1' }]])
  expect(api.inspect.mock.calls).toEqual([['1'], ['2']])
  expect(retry.map((r) => r.phase)).toEqual(['review', 'review', 'blocked', 'review', 'duplicate'])
  expect(retry[3]).toBe(result[3])
  await processBatch(retry, api, 'register', { course: 'S1' })
  expect(api.confirm).not.toHaveBeenCalled()
})
it('retries only previously approved failed saves with the original key, hash and season', async () => {
  const api = adapter()
  const rows = (await processBatch(sources, api, 'inspect')).map((r, i) => ({ ...r, approved: i !== 2 }))
  api.confirm.mockRejectedValueOnce(new Error()).mockRejectedValueOnce(new BatchError('slot', false))
  const saved = await processBatch(rows, api, 'register', { course: ' S1 ' })
  expect(saved.map((r) => r.phase)).toEqual(['failed', 'blocked', 'review', 'saved', 'duplicate'])
  api.confirm.mockClear()
  const retry = await processBatch(saved, api, 'retryRegistration', { course: 'S2' })
  expect(api.confirm.mock.calls).toEqual([[{ key: '1', sha256: 'zip-1', course: 'S1', approved: true }]])
  expect(api.stage).toHaveBeenCalledTimes(5)
  expect(api.inspect).toHaveBeenCalledTimes(5)
  expect(retry[0].phase).toBe('saved')
  await processBatch(retry, api, 'retryRegistration')
  expect(api.confirm).toHaveBeenCalledOnce()
})
it('blocks two competing files for one slot before any write and coalesces identical exports', async () => {
  const api = adapter()
  const rows = (await processBatch(sources.slice(0, 2), api, 'inspect')).map((r) => ({ ...r, approved: true }))
  rows[1].inspection!.preview.number = 1
  await expect(processBatch(rows, api, 'register', { course: 'S1' })).rejects.toThrow(/회차/)
  expect(api.confirm).not.toHaveBeenCalled()
  rows[1].inspection = rows[0].inspection
  const result = await processBatch(rows, api, 'register', { course: 'S1' })
  expect(result.map((r) => r.phase)).toEqual(['saved', 'duplicate'])
  expect(api.confirm).toHaveBeenCalledOnce()
})
