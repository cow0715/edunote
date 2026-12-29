'use client'
import { AlertMessage } from '@/components/ui/interaction'

import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
import { toast } from '@/components/ui/feedback'
import { Button } from '@/components/ui/button'
import type { PdfImportKind } from '@/lib/pdf-import/types'
import { usePdfImportJobs, type ImportJob } from './use-jobs'
import { examImportIssues, type ExamImportExclusion } from '@/lib/pdf-import/exam-completeness'
import { PilotReview } from './pilot-review'
import { bookFailures } from '@/lib/book-pdf/failure-policy'
import { ProcessingCard, ProcessingDetails } from './processing-card'

const EMPTY_JOBS: ImportJob[] = []

const labels: Record<PdfImportKind, string> = { bank_questions: '문제은행 등록', bank_explanation: '문제은행 해설', bank_book: '교재 추출', week_answers: '주차 PDF 등록' }
const kinds: Record<PdfImportKind, string> = { bank_questions: '기출 문제지', bank_explanation: '기출 해설', bank_book: '교재', week_answers: '주차 PDF' }

export function PdfImportJobList({ weekId, jobId, onOpenBook, onOpenMaterial, excludedTargetIds = [] }: { weekId?: string; jobId?: string; onOpenBook?: (id: string) => void; onOpenMaterial?: (id: string) => void; excludedTargetIds?: string[] }) {
  const client = useQueryClient()
  const completed = useRef(new Set<string>())
  const [retrying, setRetrying] = useState<string | null>(null)
  const query = usePdfImportJobs(weekId), jobs = query.data ?? EMPTY_JOBS
  useEffect(() => {
    const key = (job: (typeof jobs)[number]) => `${job.id}:${job.status}:${job.attempt}`
    const fresh = jobs.filter((job) => (job.status === 'succeeded' || job.status === 'failed') && !completed.current.has(key(job)))
    if (!fresh.length) return
    fresh.forEach((job) => completed.current.add(key(job)))
    const prefixes = weekId ? ['exam-questions', 'grade', 'week', 'answer-review'] : ['exam-bank', 'exam-bank-search', 'exam-bank-question-search', 'exam-bank-questions', 'book-pdf', 'vocab-collections']
    prefixes.forEach((prefix) => { void client.invalidateQueries({ queryKey: weekId ? [prefix, weekId] : [prefix] }) })
  }, [jobs, client, weekId])
  const visible = jobs.filter(job => (!jobId || job.id === jobId) && !excludedTargetIds.includes(job.target_id))
  const filtered = visible.filter((job) => job.status !== 'succeeded').concat(visible.filter((job) => job.status === 'succeeded').slice(0, weekId ? 3 : 30))
  if (query.error) return <AlertMessage as="div" className="rounded-xl border p-4 text-sm"><p>{query.error.message}</p><Button variant="outline" onClick={() => void query.refetch()}>다시 불러오기</Button></AlertMessage>
  if (!filtered.length) return weekId ? null : <p className="text-sm text-muted-foreground">{query.isLoading ? '처리 내역을 불러오는 중…' : '등록 내역이 없습니다.'}</p>
  async function retry(id: string) {
    setRetrying(id)
    try {
      const response = await fetch(`/api/pdf-import/jobs/${id}`, { method: 'POST' })
      if (!response.ok) {
        const body = await response.json()
        throw new Error(body.error || '재실행 실패')
      }
      toast.success('재실행을 요청했습니다.')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : '재실행 요청 실패')
    } finally {
      setRetrying(null)
      await client.invalidateQueries({ queryKey: ['pdf-import-jobs'] })
    }
  }
  async function resumeFailed(job: ImportJob) {
    setRetrying(job.id)
    try {
      const response = await fetch(`/api/pdf-import/jobs/${job.id}/resume-failed`, { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ units: bookFailures(job.result).map(u => u.unit_key), snapshot: job.updated_at, confirm: true }) })
      if (!response.ok) throw new Error((await response.json()).error || '보류 구간 재개 실패')
      toast.success('보류 구간만 재개하도록 요청했습니다.')
    } catch (error) { toast.error(error instanceof Error ? error.message : '재개 요청 실패') }
    finally { setRetrying(null); await client.invalidateQueries({ queryKey: ['pdf-import-jobs'] }) }
  }
  return <div className="space-y-3" aria-label="PDF 처리 작업" aria-live="polite">
    {filtered.map((job) => {
      const examJob = job.kind === 'bank_questions' || job.kind === 'bank_explanation'
      const excluded = job.result?.recovery_excluded === true
      const pilotWaiting = job.result?.pilot_review_required === true && job.result?.pilot_review_approved !== true
      const issues = examJob ? examImportIssues(job.result) : []
      const bookIssues = job.kind === 'bank_book' ? bookFailures(job.result) : []
      const storageError = typeof job.result?.storage_check_error === 'string' ? job.result.storage_check_error : null
      const skipped = examJob ? null : job.result?.skipped_questions ?? job.result?.skipped_pages
      const exclusions = Array.isArray(job.result?.excluded_questions) ? job.result.excluded_questions as ExamImportExclusion[] : []
      const bookHeld = job.kind === 'bank_book' && (job.status === 'failed'
        || (job.status === 'succeeded' && (bookIssues.length > 0 || job.result?.verification_unresolved === true)))
      const state = excluded ? '등록 완료' : pilotWaiting ? '전체 처리 승인 대기' : bookHeld ? '등록 보류' : issues.length ? '문항 처리 미완료'
        : storageError ? '저장 대조 확인 필요' : job.status === 'waiting_batch' ? '응답 대기' : job.status === 'queued' ? '접수 완료'
          : job.status === 'succeeded' ? job.result?.needs_review ? '검토 초안 생성 완료' : '등록 완료' : job.status === 'failed' ? '처리 실패' : '처리 중'
      const failed = !excluded && !pilotWaiting && (bookHeld || issues.length > 0 || !!storageError || job.status === 'failed')
      const storedCount = job.kind === 'bank_explanation' ? job.result?.updated : job.result?.question_count
      const progress = job.progress && job.progress.total > 0
        ? <span>{state === '등록 완료' ? `${job.progress.questions}문항` : `${job.progress.completed}/${job.progress.total}지문 처리`}</span>
        : examJob && typeof storedCount === 'number' && storedCount > 0 ? <span>{storedCount}문항 {job.kind === 'bank_explanation' ? '해설 저장' : '저장'}</span> : null
      const actions = <>
          {job.kind === 'bank_book' && onOpenBook && <Button size="sm" variant="outline" className="min-h-11" onClick={() => onOpenBook(job.target_id)}>처리 상세</Button>}
          {excluded && onOpenMaterial && typeof job.result?.registered_bank_id === 'string' && <Button size="sm" variant="outline" className="min-h-11" onClick={() => onOpenMaterial(job.result!.registered_bank_id as string)}>등록된 자료 보기</Button>}
          {(job.status === 'succeeded' || issues.length > 0) && job.kind !== 'bank_book' && onOpenMaterial && <Button size="sm" variant="outline" className="min-h-11" onClick={() => onOpenMaterial(String(job.result?.exam_id ?? job.target_id))}>{issues.length ? '저장된 자료 보기' : '자료 보기'}</Button>}
          {job.can_retry && <Button size="sm" variant="outline" className="min-h-11" disabled={retrying !== null} onClick={() => void retry(job.id)}>{retrying === job.id ? '요청 중' : job.result?.pilot_review_approved === true ? '전체 처리 재개' : '재실행'}</Button>}
          {job.can_resume_failed && job.updated_at && <Button size="sm" variant="outline" className="min-h-11" disabled={retrying !== null} onClick={() => void resumeFailed(job)}>보류 {bookIssues.length}지문만 재개</Button>}
      </>
      return <ProcessingCard key={job.id} title={job.display_title || labels[job.kind]} kind={kinds[job.kind]} status={state} attention={failed}
        progress={<>{progress}{bookIssues.length > 0 && !excluded && <span>{bookIssues.length}지문 확인 필요</span>}</>}
        actions={actions}
        details={(job.stage || job.updated_at || job.resume_after) && <ProcessingDetails label="작업 기록">
          {job.stage && <p>{job.stage}</p>}
          {job.updated_at && <p>마지막 처리 {new Date(job.updated_at).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })}</p>}
          {job.status === 'waiting_batch' && job.resume_after && <p>다음 확인 {new Date(job.resume_after).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' })}</p>}
        </ProcessingDetails>}>
        {!excluded && <div className="space-y-1 empty:hidden">
          {job.error && !bookIssues.length && <p className="mt-2 text-destructive">{job.error}</p>}
          {bookIssues.length > 0 && <ProcessingDetails label={`보류 ${bookIssues.length}지문 · 실패 구간과 사유`} attention>
            <ul className="space-y-1 text-sm text-destructive" aria-label="교재 보류 구간과 사유">{bookIssues.map(u => <li key={u.unit_key}>
              {u.labels.join(' · ')} — {{ preparation: 'PDF 준비', mapping: '문항 연결', audit: '원본 대조', enrichment: '풀이·어휘 보완' }[u.stage]}: {u.reasons.join(' / ')}
            </li>)}</ul>
            <p className="mt-1 text-muted-foreground">성공한 단계는 보존했습니다. 원인을 수정한 뒤 보류 구간만 재개할 수 있으며, 새 AI 요청에는 비용이 발생할 수 있습니다.</p>
          </ProcessingDetails>}
          {storageError && storageError !== job.error && <p className="mt-1 text-destructive">{storageError}</p>}
          {job.status === 'succeeded' && job.result?.needs_review === true && !issues.length && !storageError && <p className="text-muted-foreground">원문 정답을 확인하고 확정해 주세요. 기존 정답과 학생 답안은 변경하지 않았습니다.</p>}
          {issues.length > 0 && <AlertMessage className="rounded-xl bg-destructive/5 p-3" as="div">
            <p className="text-destructive">저장되지 않았거나 처리가 끝나지 않은 문항 {new Set(issues.map((issue) => issue.question_number)).size}개가 있습니다.</p>
            <ul className="mt-1 space-y-1 text-destructive" aria-label="미완료 문항과 사유">
              {issues.map((issue) => <li key={`${issue.stage}-${issue.question_number}`}>{issue.stage === 'questions' ? '문제' : '해설'} {issue.question_number}번: {issue.reason}</li>)}
            </ul>
          </AlertMessage>}
          {exclusions.length > 0 && <ProcessingDetails label={`추출 대상 제외 ${exclusions.length}문항`}>
            <ul className="space-y-1">{exclusions.map((item) => <li key={item.question_number}>{item.question_number}번: {item.reason}</li>)}</ul>
          </ProcessingDetails>}
          {Array.isArray(skipped) && skipped.length > 0 && <p className="text-destructive">인식하지 못한 문항: {skipped.join(', ')}번</p>}
          {Number(job.result?.answers_deleted) > 0 && <p className="text-destructive">기존 학생 답안 {Number(job.result?.answers_deleted)}개가 삭제됐습니다. 해당 문항을 확인해주세요.</p>}
          {!!job.result?.subjective_grading_failed && <p className="text-destructive">서술형 재채점 결과를 확인해주세요.</p>}
          {pilotWaiting && !onOpenBook && <PilotReview jobId={job.id} />}
          {Array.isArray(job.result?.known_source_holds) && <ul className="mt-2 text-muted-foreground">{(job.result.known_source_holds as { label: string; reason: string }[]).map(hold => <li key={hold.label}>{hold.label}: {hold.reason}</li>)}</ul>}
        </div>}
      </ProcessingCard>
    })}
  </div>
}
