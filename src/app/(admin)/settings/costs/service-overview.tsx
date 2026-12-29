'use client'
import { ActionControl } from '@/components/ui/interaction'

import { Sparkles, ScanLine, Cloud, Database, MessageSquare, Triangle, CircleDollarSign, Wallet, CheckCircle2 } from 'lucide-react'
import { services, snapshotValue, type UsageGroup } from '@/lib/costs/model'
import { estimateMoney, estimateUsage } from '@/lib/costs/estimate'
import { reconcileClaude, type ClaudeReport } from '@/lib/costs/claude-report'
import { ProviderUsageDetail } from './provider-usage-detail'
import type { CostSnapshot } from './cost-overview'
import { quotaUsage, SUPABASE_FREE_DB_BYTES, SUPABASE_FREE_STORAGE_BYTES } from '@/lib/costs/supabase-quota'

const muted = 'text-[var(--share-muted)]'
const count = (n: number) => n.toLocaleString('ko-KR', { maximumFractionDigits: 1 })
const visuals: Record<string, { tone: string; icon: typeof Cloud }> = { claude: { tone: 'orange', icon: Sparkles }, naver: { tone: 'teal', icon: ScanLine }, gcp: { tone: 'blue', icon: Cloud }, supabase: { tone: 'teal', icon: Database }, solapi: { tone: 'purple', icon: MessageSquare }, vercel: { tone: 'blue', icon: Triangle } }
const order = ['claude', 'naver', 'gcp', 'supabase', 'solapi', 'vercel']
export function ServiceOverview({ usage, snapshots, report, tail, selected, onSelect, loading, failed, environment }: {
  usage: UsageGroup[]; snapshots: CostSnapshot[]; report: ClaudeReport | null; tail: UsageGroup[]; selected: string;
  onSelect: (id: string) => void; loading: boolean; failed: boolean; environment: string;
}) {
  const get = (provider: string, metric: string) => snapshots.find(s => s.provider === provider && s.metric === metric)
  const value = (provider: string, metric: string) => { const s = get(provider, metric); return s?.amount != null ? snapshotValue(s.amount, s.currency) : '집계 대기' }
  const local = (id: string) => usage.filter(s => s.provider === id)
  // Keep the six-card layout. App-rated OpenAI calls are separate from
  // Claude's organization report and the provider-confirmed totals above.
  const openai = estimateUsage(usage, 'openai')
  const rows = order.map(id => {
    const service = services.find(s => s.id === id)!
    const wallet = id === 'solapi' ? get(id, 'balance') : undefined
    const plan = id === 'supabase' ? get(id, 'plan_free') : undefined
    const sms = id === 'solapi' ? get(id, 'sms_succeeded') : undefined
    const automatic = id === 'supabase' ? undefined : get(id, 'monthly_cost')
    const consoleSnapshot = id === 'gcp' ? get(id, 'console_monthly_cost') : undefined
    const snapshot = automatic?.amount != null ? automatic : consoleSnapshot ?? automatic
    const consoleOnly = snapshot?.metric === 'console_monthly_cost'
    const estimate = estimateUsage(usage, id === 'naver' ? 'naver' : 'claude')
    const org = id === 'claude' && report ? reconcileClaude(report, tail) : null
    const orgTokens = report?.models.reduce((n, m) => n + m.input + m.output + m.read + m.write, 0) ?? 0
    const calls = get('gcp', 'worker_executions')
    const usageText = id === 'claude' ? report ? `${count(orgTokens)} 토큰` : '조직 보고서 대기'
      : id === 'naver' ? local(id).length ? `${count(estimate.units)}건 OCR 요청` : '앱 기록 대기'
      : id === 'gcp' ? calls?.amount != null ? `${count(calls.amount)}회 실행${calls.status === 'ok' ? '' : ' · 이전 값'}` : '실행 기록 수집 대기'
      : id === 'supabase' ? `DB ${value(id, `db_bytes_${environment}`)} · Storage ${value(id, `storage_bytes_${environment}`)}`
      : id === 'solapi' ? sms?.amount != null ? `${count(sms.amount)}건 문자 발송 성공${sms.status === 'ok' ? '' : ' · 이전 값'}` : '업체 발송 통계 대기'
      : '웹·API 배포'
    const actual = id === 'supabase' ? '—' : id === 'claude' && report && report.costThrough !== report.start ? snapshotValue(report.reported, 'USD') : snapshot?.amount != null ? snapshotValue(snapshot.amount, snapshot.currency) : '집계 대기'
    const estimated = org ? snapshotValue(org.total, 'USD') : id === 'naver' && estimate.amount != null ? estimateMoney(estimate.amount, 'KRW') : '—'
    const health = id === 'supabase' ? snapshots.filter(s => s.provider === id && (s.metric.startsWith('metrics_') || s.metric === `db_bytes_${environment}`) && s.metric.endsWith(`_${environment}`)) : []
    const quotas = id === 'supabase' ? [
      { label: 'DB', source: get(id, `db_bytes_${environment}`), limit: SUPABASE_FREE_DB_BYTES },
      { label: '조직 Storage', source: get(id, 'storage_bytes_organization'), limit: SUPABASE_FREE_STORAGE_BYTES },
    ].map(q => ({ ...q, usage: quotaUsage(q.source?.amount, q.limit) })) : []
    const showOpenAI = id === 'claude' && openai.items.length > 0
    return { id, service, showOpenAI, visual: visuals[id], snapshot, wallet, plan, health, quotas, usageText, actual, estimated, consoleOnly, partial: org?.partial || ((id === 'claude' || id === 'naver') && estimate.excludedCalls > 0) }
  })
  const current = rows.find(r => r.id === selected) ?? rows[0]
  const totals = ['USD', 'KRW'].map(currency => {
    const known = rows.filter(r => r.snapshot?.amount != null && r.snapshot.currency === currency)
    // Claude's report and snapshot represent the same source; never sum both.
    const total = known.reduce((sum, r) => sum + (r.id === 'claude' && report && report.costThrough !== report.start ? report.reported : r.snapshot!.amount!), 0)
    return { currency, value: known.length ? snapshotValue(total, currency) : '집계 대기', providers: known.length }
  })
  return <section aria-label="서비스 사용량과 비용" className="space-y-5">
    <div className="cost-summary-grid grid grid-cols-2 gap-2 @min-[560px]:grid-cols-3 @min-[560px]:gap-3" aria-label="이번 달 비용 요약">
      {totals.map(t => <div key={t.currency} data-cost-tone={t.currency === 'USD' ? 'blue' : 'purple'} className="cost-tile cost-summary"><span className="cost-icon"><CircleDollarSign size={20} aria-hidden="true" /></span><p className={`mt-3 text-xs ${muted}`}>업체 조회액 · {t.currency}</p><p className="mt-2 text-[28px] font-bold tracking-tight tabular-nums">{failed ? '조회 실패' : loading ? '불러오는 중…' : t.value}</p><p className={`mt-2 text-xs ${muted}`}>{t.providers}개 업체 확인 · 미수신 비용·잔액 제외</p></div>)}
      <div data-cost-tone="teal" className="cost-tile cost-summary cost-summary-status"><span className="cost-icon"><Wallet size={20} aria-hidden="true" /></span><p className={`mt-3 text-xs ${muted}`}>월 비용 확인</p><p className="mt-2 text-[28px] font-bold tracking-tight tabular-nums">{rows.filter(r => r.snapshot?.amount != null).length} / {rows.filter(r => r.id !== 'supabase').length}</p><p className={`mt-2 text-xs ${muted}`}>Supabase는 사용량만 표시</p></div>
    </div>
    <div>
      <div className="mb-3 flex items-center justify-between gap-3"><h2 className="text-[15px] font-extrabold">서비스별 사용량</h2><span className={`text-xs ${muted}`}>카드를 선택해 상세 확인</span></div>
      <ul aria-label="서비스별 사용량과 비용" className="grid list-none gap-3 p-0 @min-[560px]:grid-cols-2 @min-[940px]:grid-cols-3">{rows.map(row => {
        const state = row.id === 'supabase' ? row.health.some(s => s.status === 'error') ? 'error' : row.health.length ? 'ok' : 'pending' : row.consoleOnly ? 'pending' : row.snapshot?.status === 'ok' ? 'ok' : row.snapshot?.status === 'error' ? 'error' : 'pending'
        const status = row.id === 'supabase' ? row.health.some(s => s.status === 'error') ? '갱신 확인 필요' : row.health.length ? '사용량 자동 수집' : '사용량 수집 대기' : row.consoleOnly ? '콘솔 확인 · 자동 수신 대기' : row.snapshot?.status === 'ok' ? '수신됨' : row.snapshot?.amount != null ? '이전 값 · 갱신 실패' : '비용 수신 대기'
        return <li key={row.id} className="min-w-0">
          <ActionControl type="button" aria-label={row.showOpenAI ? 'Claude · OpenAI' : row.service.name} aria-pressed={selected === row.id} onClick={() => onSelect(selected === row.id ? 'all' : row.id)} data-cost-tone={row.visual.tone} className={`cost-tile cost-service-card flex h-full w-full flex-col text-left outline-offset-4 ${selected === row.id ? 'cost-service-selected' : ''}`}>
            <span className="flex w-full flex-wrap items-center justify-between gap-2"><span className="flex items-center gap-2.5"><span className="cost-icon"><row.visual.icon size={18} aria-hidden="true" /></span><span className="font-bold">{row.showOpenAI ? 'Claude · OpenAI' : row.service.name}{row.plan && <span className={`ml-2 text-[11px] font-normal ${muted}`}>Free</span>}</span></span><span className="cost-badge" data-state={failed ? 'error' : state}>{!failed && state === 'ok' && <CheckCircle2 size={12} aria-hidden="true" />}{failed ? '조회 실패' : row.showOpenAI ? `Claude ${status}` : status}</span></span>
            <span className={`mt-4 text-[11px] ${muted}`}>{row.showOpenAI ? 'Claude 조직 사용량' : `사용량 · ${row.service.role}`}</span>
            <span className="mt-1 text-[17px] font-bold leading-snug tracking-tight tabular-nums">{failed ? '조회 실패' : loading ? '불러오는 중…' : row.usageText}</span>
            {row.quotas.length > 0 && <span className="mt-3 grid w-full gap-2.5">{row.quotas.map(q => <span key={q.label} className="block">
              <span className={`flex items-center justify-between gap-2 text-[11px] ${q.usage?.warning ? 'font-semibold text-[var(--share-red)]' : muted}`}><span>{q.label} · {q.label === 'DB' ? '프로젝트 500 MB' : '무료 1 GB'}</span><span>{failed ? '조회 실패' : q.usage ? `${q.usage.percent}%${q.source?.status !== 'ok' ? ' · 이전 값' : ''}` : '미수집'}</span></span>
              <span role="progressbar" aria-label={`${q.label} 무료 한도 사용률`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={!failed ? q.usage?.bar : undefined} aria-valuetext={failed ? '조회 실패' : q.usage ? `${q.usage.percent}% · ${(q.usage.remaining / 1_000_000).toLocaleString('ko-KR', { maximumFractionDigits: 1 })} MB 남음` : '미수집'} className="mt-1 block h-1.5 overflow-hidden rounded-full bg-[var(--share-box)]"><span className={`block h-full rounded-full ${q.usage?.warning ? 'bg-[var(--share-red)]' : 'cost-meter'}`} style={{ width: `${failed ? 0 : q.usage?.bar ?? 0}%` }} /></span>
              <span className={`mt-1 block text-[11px] ${muted}`}>{!failed && q.usage ? `${(q.usage.remaining / 1_000_000).toLocaleString('ko-KR', { maximumFractionDigits: 1 })} MB 남음${q.source?.status !== 'ok' ? ' · 마지막 성공값' : ''}${q.usage.warning ? ` · ${q.usage.level}` : ''}` : '잔여량 확인 대기'}</span>
            </span>)}</span>}
            {row.wallet && <span className={`mt-3 block w-full rounded-xl bg-[var(--share-box)] px-3 py-2 ${row.wallet.status !== 'ok' ? 'text-[var(--share-red)]' : ''}`}><span className={`block text-[11px] ${muted}`}>계정 잔액 · 조회 시점</span><span className="mt-0.5 block text-xl font-bold tabular-nums">{failed ? '조회 실패' : row.wallet.amount != null ? snapshotValue(row.wallet.amount, 'KRW') : '조회 대기'}</span><span className={`mt-0.5 block text-[10px] ${muted}`}>{new Date(row.wallet.updated_at).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' })}{row.wallet.status !== 'ok' ? ' · 갱신 실패, 이전 값' : ' · 포인트 제외'}</span></span>}
            {row.id === 'solapi' && !row.wallet && <span className={`mt-2 text-xs ${muted}`}>계정 잔액 · 수집 대기</span>}
            {row.id !== 'supabase' && <span className={`mt-3 grid w-full gap-3 border-t border-[var(--share-line-strong)] pt-3 ${row.id === 'solapi' ? 'grid-cols-1' : 'grid-cols-2'}`}>
              <span><span className={`block text-[11px] ${muted}`}>{row.id === 'solapi' ? '이번 달 사용액' : '실제 비용'} · {row.consoleOnly ? '콘솔 확인' : '업체 조회'}</span><span className="mt-1 block text-lg font-bold tabular-nums">{failed ? '조회 실패' : loading ? '불러오는 중…' : row.actual}</span></span>
              {row.id !== 'solapi' && <span><span className={`block text-[11px] ${muted}`}>예상 비용 · 청구 전</span><span className="mt-1 block text-lg font-semibold tabular-nums">{failed ? '조회 실패' : loading ? '불러오는 중…' : row.estimated}</span></span>}
            </span>}
            {row.id !== 'solapi' && row.snapshot && <span className={`mt-2 block text-[10px] ${muted}`}>비용 확인 {new Date(row.snapshot.updated_at).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' })}</span>}
            {row.showOpenAI && <span className="mt-3 flex w-full flex-wrap items-end justify-between gap-2 border-t border-[var(--share-line-strong)] pt-3">
              <span>
                <span className={`block text-[11px] ${muted}`}>OpenAI 앱 호출 · 크레딧 차감 전</span>
                <span className="mt-1 block text-lg font-semibold tabular-nums">{failed ? '조회 실패' : loading ? '불러오는 중…' : openai.amount === null ? '단가 확인 필요' : estimateMoney(openai.amount, 'USD')}</span>
              </span>
              <span className={`text-xs tabular-nums ${muted}`}>{count(openai.calls)}회{openai.excludedCalls > 0 && ` · ${count(openai.excludedCalls)}회 계산 제외`}</span>
            </span>}
            <span className={`mt-3 flex w-full items-center justify-between gap-2 text-[11px] ${muted}`}><span>{row.partial ? '일부 사용량 기준 예상' : row.id === 'supabase' ? 'Free · 사용량과 잔여 한도' : row.id === 'solapi' ? '잔액은 비용 합계에서 제외' : '실제 비용과 예상 비용은 별도'}</span><span className="cost-accent font-semibold">{selected === row.id ? '상세 닫기 ↑' : '상세 보기 ↓'}</span></span>
          </ActionControl>
        </li>
      })}</ul>
    </div>
    {selected !== 'all' && <section aria-label={current.service.name + ' 상세'} className="rounded-panel bg-[var(--share-card)] p-5">
      <div className="flex items-center justify-between gap-3"><div><h2 className="text-[15px] font-extrabold">{current.service.name} 상세</h2><p className={`mt-1 text-xs ${muted}`}>{current.usageText}</p></div><a href={current.service.url} target="_blank" rel="noreferrer" className="text-xs text-[var(--share-blue)]">업체 콘솔 ↗</a></div>
      {selected !== 'supabase' && <div className={`mt-5 grid gap-4 ${selected === 'solapi' ? 'sm:grid-cols-2' : 'sm:grid-cols-3'}`}><div><p className={`text-xs ${muted}`}>업체 월 조회액</p><p className="mt-1 text-xl font-bold tabular-nums">{current.actual}</p></div>{selected !== 'solapi' && <div><p className={`text-xs ${muted}`}>현재 예상 · 청구 전</p><p className="mt-1 text-xl font-bold tabular-nums">{current.estimated}</p></div>}<div><p className={`text-xs ${muted}`}>조회·콘솔 확인 시각 · 한국 시간</p><p className="mt-2 text-sm tabular-nums">{(current.snapshot?.amount != null || current.plan) ? new Date((current.snapshot ?? current.plan)!.updated_at).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' }) : '수신 대기'}</p></div></div>}
      <p className={`mt-4 border-t border-[var(--share-line-strong)] pt-4 text-xs leading-relaxed ${muted}`}>{selected === 'claude' ? '조직 전체 UTC 월 누계입니다. 업체 조회액에 이후 토큰 예상액을 더하며 같은 시간의 앱 기록은 중복 합산하지 않습니다.' : selected === 'gcp' ? '실행 횟수와 실행 시간은 Cloud Run에 보존된 기록 중 선택한 월에 시작한 실행 기준이며 삭제된 과거 기록은 제외됩니다. 비용은 BigQuery 청구 데이터입니다. 실행 시간은 과금 CPU 시간이 아니며, 실패한 실행도 자원을 사용합니다. 비용 수신 대기는 0원을 의미하지 않습니다. 콘솔 확인액은 수동 확인 시점의 값이며 자동 청구 데이터가 도착하면 대체됩니다.' : selected === 'naver' ? '앱 기록 기준 예상액은 General OCR 요청당 3원이며 무료분·할인·부가세 차감 전입니다. 계정 전체 청구액과 범위가 다를 수 있습니다.' : selected === 'solapi' ? '한국 시간 선택 월의 계정 전체 업체 통계입니다. 문자 발송 성공 건수는 SMS·LMS·MMS를 합산합니다. 사용 금액은 예치금·캐시 사용액이며 포인트는 별도로 표시합니다. 업체 반환값의 환불액을 다시 차감하지 않습니다. 앱 외 발송도 포함될 수 있습니다.' : selected === 'supabase' ? '선택한 환경의 현재 DB·Storage 사용량과 DB 상태를 자동 수집합니다. Free 플랜에서는 사용량 중심으로 확인합니다.' : '업체 비용 보고서를 연결하면 월 조회액을 표시합니다. 조회값이 없을 때 0원으로 간주하지 않습니다.'}</p>
      {selected === 'gcp' && <dl className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">{[['worker_succeeded', '성공'], ['worker_failed', '실패'], ['worker_running', '진행 중'], ['worker_wall_seconds', '실행 시간 합계']].map(([metric, label]) => <div key={metric}><dt className={`text-xs ${muted}`}>{label}</dt><dd className="mt-1 font-semibold tabular-nums">{value('gcp', metric)}</dd></div>)}</dl>}
      <ProviderUsageDetail provider={selected} snapshots={snapshots} environment={environment} />
    </section>}
  </section>
}
