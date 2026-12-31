import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import { linkedBookProfile, listBookBundles, readPilotReview } from '@/lib/book-pdf/bundle-queries'
import { changeQuestionState } from '@/lib/services/question-state'

const query = vi.hoisted(() => vi.fn())
vi.mock('server-only', () => ({}))
vi.mock('@/lib/db/pool', () => ({ getPool: () => ({ query }) }))

function fixture(data: unknown) {
  const chain = {
    from: vi.fn().mockReturnThis(), select: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(), gt: vi.fn().mockReturnThis(), order: vi.fn().mockReturnThis(),
    limit: vi.fn().mockResolvedValue({ data }), maybeSingle: vi.fn().mockResolvedValue({ data }),
  }
  return { chain, db: chain as unknown as SupabaseClient }
}

describe('server-side book reads', () => {
  it('keeps lease, type, expiry and worker status checks on legacy jobs', async () => {
    const { chain, db } = fixture({ bundle_id: 'bundle', job: { lease_token: 'current' } })
    expect(await linkedBookProfile(db, 'job', 'old')).toBeNull()
    expect(await linkedBookProfile(db, 'job', 'current')).toEqual({
      bookProfile: 'jugis-two-column-v1', bundleId: 'bundle',
    })
    expect(chain.eq.mock.calls.slice(0, 3)).toEqual([
      ['job_id', 'job'], ['job.kind', 'bank_book'], ['job.status', 'running'],
    ])
    expect(chain.gt).toHaveBeenCalledWith('job.lease_expires_at', 'now')
    expect(chain.select).toHaveBeenCalledWith('bundle_id,job:pdf_import_job!inner(lease_token)')
  })

  it('reads approval and its current snapshot in one owner-scoped query', async () => {
    const { chain, db } = fixture(null)
    expect((await readPilotReview(db, 'document', 'owner')).data).toBeNull()
    expect(chain.from).toHaveBeenCalledWith('book_pilot_snapshot')
    expect(chain.eq.mock.calls).toEqual([['document_id', 'document'], ['teacher_id', 'owner']])
    expect(chain.select).toHaveBeenCalledWith('phase,review:pilot_review,snapshot_current,approved')
  })

  it('preserves ordered files, pricing, status precedence and empty bundles', async () => {
    const { chain, db } = fixture([{ files: [
      { document_status: 'published', job_status: 'failed', limit_usd: 0, spent_usd: 1.25 },
      { document_status: 'processing', job_status: null, limit_usd: null },
      { document_status: 'review', job_status: 'running', limit_usd: 10 },
    ] }, { files: null }])
    expect((await listBookBundles(db, 'teacher')).data).toEqual([{ files: [
      { status: 'published', limit_usd: 0, spent_usd: 1.25 },
      { status: 'queued', limit_usd: 5 },
      { status: 'running', limit_usd: 10 },
    ] }, { files: [] }])
    expect(chain.eq).toHaveBeenCalledWith('teacher_id', 'teacher')
    expect(chain.order).toHaveBeenCalledWith('created_at', { ascending: false })
    expect(chain.limit).toHaveBeenCalledWith(20)
  })
})

describe('question visibility changes', () => {
  beforeEach(() => { query.mockReset().mockResolvedValue({ rowCount: 1 }) })
  it('rejects absent owners and never treats them as editors', async () => {
    expect(await changeQuestionState('id', { action: 'delete', owner: '' })).toBe(false)
    expect(query).not.toHaveBeenCalled()
  })
  it('keeps the first deletion timestamp and distinguishes editor access', async () => {
    await changeQuestionState('id', { action: 'delete', owner: 'owner' })
    expect(query).toHaveBeenCalledWith(expect.stringContaining('coalesce(deleted_at,now())'), ['id', false, 'owner'])
    await changeQuestionState('id', { action: 'editor-delete' })
    expect(query).toHaveBeenLastCalledWith(expect.stringContaining('owner_key=$3'), ['id', true, null])
  })
  it('does not withdraw expired or already deleted questions', async () => {
    query.mockResolvedValueOnce({ rowCount: 0 })
    expect(await changeQuestionState('id', { action: 'withdraw', owner: 'owner' })).toBe(false)
    expect(query).toHaveBeenCalledWith(expect.stringContaining('deleted_at is null and expires_at>now()'), ['id', 'owner'])
  })
})
