// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { CostOverview } from '@/app/(admin)/settings/costs/cost-overview'
import { MODEL_IDS } from '@/lib/llm/models'
import { costReportFixture } from '../fixtures/cost-report'
afterEach(cleanup)
describe('service cost workspace', () => {
  it('shows OpenAI app estimates and their source separately from the Claude report and confirmed totals', () => {
    const row = { provider: 'openai', feature: 'week.parseAnswers', model: MODEL_IDS.sol, calls: 3, units: 3, input_tokens: 400_000,
      output_tokens: 300, cache_read_tokens: 100_000, cache_write_tokens: 0, service_tier: 'batch' as const, estimated_usd: 1.2345 }
    render(<CostOverview usage={[row, { ...row, model: 'unknown', calls: 1, estimated_usd: null }]} snapshots={[
      { provider: 'claude', metric: 'monthly_cost', currency: 'USD', amount: 7, status: 'ok', updated_at: '2026-12-15T00:00:00Z' },
    ]} loading={false} tracking failed={false} />)
    const list = within(screen.getByRole('list', { name: '서비스별 사용량과 비용' }))
    expect(list.getAllByRole('listitem')).toHaveLength(6)
    const ai = list.getByRole('button', { name: 'Claude · OpenAI' })
    expect(within(ai).getByText('US$1.2345')).toBeTruthy()
    expect(within(ai).getByText(/1회 계산 제외/)).toBeTruthy()
    const summary = within(screen.getByLabelText('이번 달 비용 요약'))
    expect(summary.getByText('US$7.00')).toBeTruthy()
    expect(summary.queryByText('US$1.2345')).toBeNull()
    fireEvent.click(ai)
    const detail = within(screen.getByRole('region', { name: 'OpenAI 앱 사용 내역' }))
    expect(detail.getByText(/크레딧 차감 전/)).toBeTruthy()
    expect(detail.getByText(/Batch · 3회/)).toBeTruthy()
    // Unpriced calls still contribute to measured token totals.
    expect(detail.getByText('800,000')).toBeTruthy()
    expect(detail.getByRole('link', { name: 'OpenAI 사용량 확인' }).getAttribute('href')).toBe('https://platform.openai.com/usage')
    expect(within(screen.getByRole('region', { name: 'Claude 상세' })).queryByText('US$1.2345')).toBeNull()
  })
  it('shows remaining quota on the collapsed Supabase card and separates SOLAPI wallet from spend', () => {
    const sample = { provider: 'supabase', metric: 'db_bytes_production', currency: 'BYTES', amount: 450_000_000, status: 'ok', updated_at: '2026-10-23T12:00:00Z' }
    render(<CostOverview usage={[]} snapshots={[sample,
      { ...sample, metric: 'storage_bytes_organization', amount: 900_000_000 },
      { ...sample, provider: 'solapi', metric: 'balance', currency: 'KRW', amount: 19733 },
      { ...sample, provider: 'solapi', metric: 'monthly_cost', currency: 'KRW', amount: 12652.2 },
    ]} loading={false} tracking failed={false} />)
    const supabase = within(screen.getByRole('button', { name: 'Supabase' }))
    expect(supabase.getByRole('progressbar', { name: 'DB 무료 한도 사용률' }).getAttribute('aria-valuenow')).toBe('90')
    expect(supabase.queryByText(/실제 비용/)).toBeNull()
    expect(supabase.queryByText(/예상 비용/)).toBeNull()
    expect(supabase.getByText(/50 MB 남음/)).toBeTruthy()
    expect(supabase.getByText(/100 MB 남음/)).toBeTruthy()
    expect(screen.queryByRole('region', { name: 'Supabase 무료 한도' })).toBeNull()
    const solapi = within(screen.getByRole('button', { name: 'SOLAPI' }))
    expect(solapi.queryByText(/예상 비용/)).toBeNull()
    expect(solapi.getByText('₩19,733')).toBeTruthy()
    expect(solapi.getByText('₩12,652.2')).toBeTruthy()
    expect(within(screen.getByLabelText('이번 달 비용 요약')).queryByText('₩19,733')).toBeNull()
    expect(screen.queryByText('₩32,385.2')).toBeNull()
  })
  it('puts cost totals first and shows Supabase quotas only when selected', () => {
    const { container } = render(<CostOverview usage={[]} snapshots={[]} loading={false} tracking failed={false} />)
    const summary = screen.getByLabelText('이번 달 비용 요약')
    const table = screen.getByRole('list', { name: '서비스별 사용량과 비용' })
    expect(summary.compareDocumentPosition(table) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(container.querySelector('.cost-visual')?.firstElementChild?.contains(summary)).toBe(true)
    expect(screen.queryByRole('region', { name: 'Supabase 무료 한도' })).toBeNull()
    const button = within(table).getByRole('button', { name: 'Supabase' })
    fireEvent.click(button)
    expect(screen.getByRole('region', { name: 'Supabase 무료 한도' })).toBeTruthy()
    fireEvent.click(button)
    expect(screen.queryByRole('region', { name: 'Supabase 무료 한도' })).toBeNull()
    expect(within(table).getAllByRole('button')).toHaveLength(6)
  })
  it('keeps all six services visible and opens one detail with usage and separate cost sources', () => {
    render(<CostOverview usage={[]} report={costReportFixture()} snapshots={[
      { provider: 'gcp', metric: 'worker_executions', currency: 'COUNT', amount: 15, status: 'ok', updated_at: '2026-10-22T12:00:00Z' },
      { provider: 'solapi', metric: 'balance', currency: 'KRW', amount: 19733, status: 'ok', updated_at: '2026-10-22T12:00:00Z' },
    ]} loading={false} tracking failed={false} />)
    const list = within(screen.getByRole('list', { name: '서비스별 사용량과 비용' }))
    expect(list.getAllByRole('listitem')).toHaveLength(6)
    expect(screen.queryByRole('table', { name: '서비스별 사용량과 비용' })).toBeNull()
    for (const card of list.getAllByRole('button')) {
      const name = card.getAttribute('aria-label')
      if (name !== 'Supabase') expect(within(card).getByText(/실제 비용 ·|이번 달 사용액 ·/)).toBeTruthy()
      if (name !== 'Supabase' && name !== 'SOLAPI') expect(within(card).getByText('예상 비용 · 청구 전')).toBeTruthy()
      else expect(within(card).queryByText('예상 비용 · 청구 전')).toBeNull()
    }
    expect(list.getByText('15회 실행')).toBeTruthy()
    for (const name of ['Claude', '네이버 CLOVA', 'GCP', 'Supabase', 'SOLAPI', 'Vercel']) expect(list.getByRole('button', { name })).toBeTruthy()
    fireEvent.click(list.getByRole('button', { name: 'GCP' }))
    expect(screen.getByRole('region', { name: 'GCP 상세' })).toBeTruthy()
    expect(screen.queryByRole('region', { name: 'Claude 상세' })).toBeNull()
    expect(screen.getByText(/실행 시간은 과금 CPU 시간이 아니며/)).toBeTruthy()
    fireEvent.click(list.getByRole('button', { name: 'SOLAPI' }))
    expect(within(screen.getByRole('region', { name: 'SOLAPI 상세' })).queryByText('₩19,733')).toBeNull()
    expect(screen.getAllByText('미수신 비용·잔액 제외', { exact: false })).toHaveLength(2)
  })
  it('uses a labeled console fallback only until the automatic GCP amount arrives', () => {
    const snapshots = [{ provider: 'gcp', metric: 'console_monthly_cost', currency: 'KRW', amount: 20, status: 'ok', updated_at: '2026-10-22T12:00:00Z' }]
    const props = { usage: [], snapshots, loading: false, tracking: true, failed: false }
    const view = render(<CostOverview {...props} />)
    expect(screen.getByText('콘솔 확인 · 자동 수신 대기')).toBeTruthy()
    view.rerender(<CostOverview {...props} snapshots={[...snapshots, { ...snapshots[0], metric: 'monthly_cost', amount: 21 }]} />)
    expect(screen.queryByText('콘솔 확인 · 자동 수신 대기')).toBeNull()
    expect(within(screen.getByRole('list', { name: '서비스별 사용량과 비용' })).getByText('₩21')).toBeTruthy()
    expect(screen.queryByText('₩41')).toBeNull()
  })
  it('shows provider SMS counts and spend while keeping Supabase plan and old invoice outside monthly totals', () => {
    const snapshot = { provider: 'solapi', metric: 'monthly_cost', currency: 'KRW', amount: 12652.2, status: 'ok', updated_at: '2026-10-23T00:00:00Z' }
    render(<CostOverview usage={[]} snapshots={[snapshot, { ...snapshot, metric: 'sms_succeeded', currency: 'COUNT', amount: 330 }, { ...snapshot, provider: 'supabase', metric: 'plan_free', currency: 'USD', amount: 0 }, { ...snapshot, provider: 'supabase', metric: 'invoice_last_amount', currency: 'USD', amount: 999 }, { ...snapshot, provider: 'supabase', metric: 'monthly_cost', currency: 'USD', amount: 999 }]} loading={false} tracking failed={false} />)
    const table = within(screen.getByRole('list', { name: '서비스별 사용량과 비용' }))
    expect(table.getByText('330건 문자 발송 성공')).toBeTruthy()
    expect(table.getByText('₩12,652.2')).toBeTruthy()
    expect(table.getByText('Free')).toBeTruthy()
    fireEvent.click(table.getByRole('button', { name: 'Supabase' }))
    const detail = within(screen.getByRole('region', { name: 'Supabase 상세' }))
    expect(detail.getByText('현재 DB 상태')).toBeTruthy()
    expect(detail.queryByText(/청구서|청구주기|업체 월 조회액/)).toBeNull()
    expect(screen.queryByText(/US\$999.00/)).toBeNull()
    expect(screen.queryByText('US$999.00', { exact: true })).toBeNull()
  })

})
