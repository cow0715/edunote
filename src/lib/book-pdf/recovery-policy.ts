import type { BookVerification } from './types'
import type { PdfImportJob } from '../pdf-import/types'
import { oldMetadataRevision } from './academic-year'

/** Change only when a deployed recovery policy can address a previous hold. */
export const NATIVE_RECOVERY_REVISION = 6

// Version only the free inventory step. Never reset paid quality attempts,
// proof identities or the representative-window approval when a heading changes.
export const BOOK_INVENTORY_REVISION = 2

/** Old results did not distinguish the inventory gate from pilot/metadata
 * failures structurally. Only its specific heading and answer errors qualify. */
export function canRecheckBookInventory(errors: unknown, revision: unknown) {
  return revision === undefined && Array.isArray(errors) && errors.some(message => typeof message === 'string'
    && /^(?:교재의 강·회차·문항 식별표기를 찾지 못했습니다\.|\d+쪽: 지원하지 않거나 읽지 못한 교재 문항 표기|\d+~\d+쪽: 문항 표기 \d+개와 원문 정답 \d+개가 일치하지 않습니다\.)/u.test(message))
}

export function needsUpdatedNativeRecovery(proof: BookVerification) {
  return proof.protocol === 2 && proof.status === 'unresolved' && proof.exhausted === true
    && (proof.recovery_revision ?? 1) < NATIVE_RECOVERY_REVISION
}

export function bookQualityRetryBlocked(job: Pick<PdfImportJob, 'kind' | 'result'>) {
  if (job.kind !== 'bank_book' || job.result?.verification_unresolved !== true) return false
  if (job.result.metadata_conflict === true && oldMetadataRevision(job.result.metadata_revision)) return false
  if (job.result.recovery_revision === NATIVE_RECOVERY_REVISION
    && !job.result.metadata_conflict && !job.result.manual_resume_only && !job.result.batch_stopped && !job.result.batch_exhausted
    && !job.result.pilot_review_required && canRecheckBookInventory(job.result.inventory_errors, job.result.inventory_revision)) return false
  const revision = job.result.recovery_revision ?? 1
  return typeof revision !== 'number' || !Number.isInteger(revision) || revision >= NATIVE_RECOVERY_REVISION
}
