import { createClient } from '@/lib/supabase/client'
import { ZIP_LIMIT } from './weekly-mock'
import { BatchError, type BatchAdapter } from './weekly-mock-batch'

export async function weeklyMockRequest<T>(body?: object, id?: string): Promise<T> {
  const res = await fetch(
    '/api/weekly-mocks' + (id ? '?id=' + encodeURIComponent(id) : ''),
    body
      ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }
      : { cache: 'no-store' },
  )
  const data = await res.json()
  if (!res.ok)
    throw new BatchError(
      data.error || '처리하지 못했습니다.',
      res.status >= 500 || [408, 429].includes(res.status),
    )
  return data
}
// Both manual and Drive sources finish staging with a teacher-scoped private ZIP key.
export function weeklyMockAdapter<S>(stage: BatchAdapter<S>['stage']): BatchAdapter<S> {
  return {
    stage,
    inspect: (key) => weeklyMockRequest({ op: 'preview', key }),
    confirm: (approval) => weeklyMockRequest({ op: 'confirm', ...approval }),
  }
}

export type WorkSource = File | { name: string; workKey: string }
export type Unfinished = {
  id: string
  filename: string
  stage: 'upload' | 'inspect' | 'review' | 'confirm' | 'blocked'
  course: string | null
  updated_at: string
  expires_at: string
}
export const localWeeklyMocks = weeklyMockAdapter<WorkSource>(async (file) => {
  if ('workKey' in file) return file.workKey
  if (!/\.zip$/i.test(file.name) || !file.size || file.size > ZIP_LIMIT)
    throw new BatchError('32MB 이하의 EX2 ZIP을 선택해 주세요.', false)
  const { key, path, token } = await weeklyMockRequest<{ key: string; path: string; token: string }>({
    op: 'upload',
    filename: file.name.slice(0, 255),
    size: file.size,
  })
  const { error } = await createClient()
    .storage.from('weekly-mock-ex2')
    .uploadToSignedUrl(path, token, new Blob([file], { type: 'application/zip' }))
  if (error) throw new BatchError('ZIP 전송에 실패했습니다.', true)
  return key
})
