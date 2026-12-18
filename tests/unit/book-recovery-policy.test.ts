import { describe, expect, it } from 'vitest'
import { BOOK_INVENTORY_REVISION, bookQualityRetryBlocked, needsUpdatedNativeRecovery, NATIVE_RECOVERY_REVISION } from '@/lib/book-pdf/recovery-policy'
import { nativeFixture } from '../fixtures/book-native'

describe('versioned textbook recovery', () => {
  it('retries old native holds only after recovery policy changes', () => {
    const proof = { ...nativeFixture().proof, status: 'unresolved' as const, exhausted: true }
    expect(needsUpdatedNativeRecovery(proof)).toBe(true)
    expect(needsUpdatedNativeRecovery({ ...proof, recovery_revision: NATIVE_RECOVERY_REVISION })).toBe(false)
    expect(needsUpdatedNativeRecovery({ ...proof, status: 'passed' })).toBe(false)
  })
  it('blocks repeated and malformed quality retries while retaining transient retries', () => {
    const job = { kind: 'bank_book' as const, result: { verification_unresolved: true } }
    expect(bookQualityRetryBlocked(job)).toBe(false)
    for (const recovery_revision of [NATIVE_RECOVERY_REVISION, NATIVE_RECOVERY_REVISION + 1, 'bad']) {
      expect(bookQualityRetryBlocked({ ...job, result: { ...job.result, recovery_revision } })).toBe(true)
    }
    expect(bookQualityRetryBlocked({ kind: 'bank_questions', result: job.result })).toBe(false)
    expect(bookQualityRetryBlocked({ kind: 'bank_book', result: null })).toBe(false)
  })
  it('allows one user retry of a pre-analysis format hold without reopening paid or blocked jobs', () => {
    const result = { verification_unresolved: true, recovery_revision: NATIVE_RECOVERY_REVISION, metadata_revision: 2,
      inventory_errors: ['12~12쪽: 문항 표기 1개와 원문 정답 0개가 일치하지 않습니다.'] }
    const blocked = (patch: Record<string, unknown>) => bookQualityRetryBlocked({ kind: 'bank_book', result: { ...result, ...patch } })
    expect(blocked({})).toBe(false)
    expect(blocked({ inventory_revision: BOOK_INVENTORY_REVISION })).toBe(true)
    expect(blocked({ inventory_revision: 'bad' })).toBe(true)
    expect(blocked({ inventory_errors: ['대표 구간에 미완료 항목이 있습니다.'] })).toBe(true)
    expect(blocked({ inventory_errors: ['문항 식별표기가 중복되거나 배정되지 않았습니다.'] })).toBe(true)
    for (const flag of ['metadata_conflict', 'batch_stopped', 'batch_exhausted', 'manual_resume_only', 'pilot_review_required']) {
      expect(blocked({ [flag]: true })).toBe(true)
    }
  })
  it('reopens only the old metadata gate without reopening paid quality holds', () => {
    const job={kind:'bank_book' as const,result:{verification_unresolved:true,recovery_revision:NATIVE_RECOVERY_REVISION,metadata_conflict:true}}
    expect(bookQualityRetryBlocked(job)).toBe(false)
    expect(bookQualityRetryBlocked({...job,result:{...job.result,metadata_revision:2}})).toBe(true)
    expect(bookQualityRetryBlocked({...job,result:{...job.result,metadata_revision:'bad'}})).toBe(true)
    expect(bookQualityRetryBlocked({...job,result:{...job.result,metadata_conflict:false}})).toBe(true)
  })
})
