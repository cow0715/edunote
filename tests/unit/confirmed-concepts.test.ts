import { afterEach, expect, it, vi } from 'vitest'
import { analyzeConfirmedQuestions } from '@/components/grade/answer-sheet-uploader'

afterEach(() => { vi.unstubAllGlobals() })

it('continues concept analysis after confirmation until all batches finish', async () => {
  const request = vi.fn()
    .mockResolvedValueOnce(Response.json({ processed: 4, remaining: 2 }))
    .mockResolvedValueOnce(Response.json({ processed: 2, remaining: 0 }))
  vi.stubGlobal('fetch', request)
  await analyzeConfirmedQuestions('week')
  expect(request).toHaveBeenCalledTimes(2)
  expect(request).toHaveBeenCalledWith('/api/weeks/week/concepts-drain', { method: 'POST' })
})

it('stops on stalled analysis or network failure without rejecting confirmation', async () => {
  const request = vi.fn()
    .mockRejectedValueOnce(new Error('offline'))
    .mockImplementation(() => Promise.resolve(Response.json({ processed: 1, remaining: 2 })))
  vi.stubGlobal('fetch', request)
  await analyzeConfirmedQuestions('week')
  await analyzeConfirmedQuestions('week')
  expect(request).toHaveBeenCalledTimes(3)
})
