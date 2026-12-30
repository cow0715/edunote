import type { MockPreview, SavedMock } from './weekly-mock'

export type Inspection = {
  preview: MockPreview
  sha256: string
  contentHash?: string
  existing?: string | null
  conflict?: string
  compareId?: string
}
type Receipt = { material: SavedMock; duplicate?: boolean }
export type Approval = { key: string; sha256: string; course: string; approved: true }
export type BatchAdapter<S> = {
  stage: (source: S) => Promise<string>
  inspect: (key: string) => Promise<Inspection>
  confirm: (approval: Approval) => Promise<Receipt>
}
export class BatchError extends Error {
  constructor(
    message: string,
    readonly retryable: boolean,
  ) {
    super(message)
  }
}
type Phase = 'pending' | 'review' | 'saved' | 'duplicate' | 'failed' | 'blocked'
type Step = 'stage' | 'inspect' | 'confirm'
export type BatchRow<S> = {
  source: S
  phase: Phase
  key?: string
  inspection?: Inspection
  approved?: boolean
  receipt?: Receipt
  failure?: { step: Step; message: string; approval?: Approval }
}
export function pending<S>(source: S): BatchRow<S> {
  return { source, phase: 'pending' }
}
export type BatchAction = 'inspect' | 'retryInspection' | 'register' | 'retryRegistration'
export function eligible<S>(row: BatchRow<S>, action: BatchAction) {
  switch (action) {
    case 'inspect':
      return row.phase === 'pending'
    case 'register':
      return row.phase === 'review' && !!row.approved
    case 'retryInspection':
      return row.phase === 'failed' && row.failure?.step !== 'confirm'
    case 'retryRegistration':
      return row.phase === 'failed' && row.failure?.step === 'confirm'
  }
}

// The adapter owns transport only. A retry resumes from the last successful
// checkpoint and never promotes a freshly inspected source to approved.
export async function processBatch<S>(
  input: readonly BatchRow<S>[],
  adapter: BatchAdapter<S>,
  action: BatchAction,
  options: {
    course?: string
    progress?: (rows: BatchRow<S>[], index: number, done: number, total: number) => void
  } = {},
) {
  const rows = [...input]
  const targets = rows.flatMap((r, i) => (eligible(r, action) ? [i] : []))
  const course = options.course?.trim()
  if (action === 'register') {
    if (!course || course.length > 80) throw new Error('과정 및 시즌을 확인해 주세요.')
    const slots = new Map<string, Inspection>()
    for (const index of targets) {
      const item = rows[index].inspection
      if (!item) throw new Error('검사 결과가 없습니다.')
      const { number, form, externalId, fingerprint } = item.preview
      for (const key of [
        (item.preview.kind ?? 'half_mock') + ':' + number + '-' + form,
        'text:' + fingerprint,
        ...(externalId ? ['id:' + externalId] : []),
      ]) {
        const previous = slots.get(key)
        if (previous && (previous.contentHash ?? previous.sha256) !== (item.contentHash ?? item.sha256))
          throw new Error(
            '같은 회차·형, 문항 또는 자료 ID에 서로 다른 파일이 선택됐습니다. 한 파일만 승인해 주세요.',
          )
        slots.set(key, item)
      }
    }
  }
  const completed = new Map<string, Receipt>()
  for (const [done, index] of targets.entries()) {
    const row = rows[index]
    options.progress?.([...rows], index, done, targets.length)
    let key = row.key
    let step: Step = key ? 'inspect' : 'stage'
    let approval = row.failure?.approval
    try {
      if (action === 'register' || action === 'retryRegistration') {
        step = 'confirm'
        const item = row.inspection
        if (action === 'register' && key && course && item)
          approval = { key, course, sha256: item.sha256, approved: true }
        if (!approval || !item || approval.key !== key || approval.sha256 !== item.sha256 || !row.approved)
          throw new BatchError('다시 검토해 주세요.', false)
        const identity = item.contentHash ?? item.sha256
        const previous = completed.get(identity)
        const receipt = previous ? { ...previous, duplicate: true } : await adapter.confirm(approval)
        completed.set(identity, receipt)
        rows[index] = {
          ...row,
          receipt,
          phase: receipt.duplicate ? 'duplicate' : 'saved',
          failure: undefined,
          approved: false,
        }
      } else {
        key ??= await adapter.stage(row.source)
        step = 'inspect'
        const inspection = await adapter.inspect(key)
        rows[index] = {
          source: row.source,
          key,
          inspection,
          phase: inspection.conflict ? 'blocked' : inspection.existing ? 'duplicate' : 'review',
          failure: inspection.conflict ? { step, message: inspection.conflict } : undefined,
        }
      }
    } catch (e) {
      const blocked = e instanceof BatchError && !e.retryable
      rows[index] = {
        ...row,
        key,
        phase: blocked ? 'blocked' : 'failed',
        failure: {
          step,
          approval,
          message:
            e instanceof BatchError
              ? e.message
              : '요청을 완료하지 못했습니다. 연결을 확인하고 다시 시도해 주세요.',
        },
      }
    }
  }
  return rows
}
