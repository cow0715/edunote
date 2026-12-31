'use client'
import Link from 'next/link'
import { ActionControl, AlertMessage } from '@/components/ui/interaction'

import { useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import dynamic from 'next/dynamic'

const ModelCompare = dynamic(() => import('@/components/dev/model-compare'), { ssr: false })
const OcrTest = dynamic(() => import('@/components/dev/ocr-test'), { ssr: false })

// ── DB 상태 ──────────────────────────────────────────────────────────────
type DbStatus = { ok: boolean; label: string; url: string; isProd: boolean; userEmail: string | null; tableCount: number | null }

async function fetchDbStatus(): Promise<DbStatus> {
  const supabase = createClient()
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? ''
  // 운영/개발 판별: NEXT_PUBLIC_DB_ENV(prod|dev) 가 있으면 우선, 없으면 빌드 모드로 추정
  const dbEnv = process.env.NEXT_PUBLIC_DB_ENV
  const isProd = dbEnv ? dbEnv === 'prod' : process.env.NODE_ENV === 'production'

  const [{ data: { user } }, { count, error }] = await Promise.all([
    supabase.auth.getUser(),
    supabase.from('class').select('*', { count: 'exact', head: true }),
  ])

  return {
    ok: !error,
    label: isProd ? '운영 DB' : '개발 DB',
    url,
    isProd,
    userEmail: user?.email ?? null,
    tableCount: count,
  }
}

// ── 컴포넌트 ─────────────────────────────────────────────────────────────
function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="rounded-2xl border border-border/50 bg-card p-5 shadow-sm">
      <h2 className="mb-4 text-sm font-semibold text-foreground">{title}</h2>
      {children}
    </div>
  )
}

function Badge({ children, color }: { children: React.ReactNode; color: 'green' | 'red' | 'gray' }) {
  const cls = {
    green: 'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400',
    red:   'bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400',
    gray:  'bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-400',
  }[color]
  return <span className={`inline-block rounded-full px-2 py-0.5 text-xs font-medium ${cls}`}>{children}</span>
}

const TABS = ['개발 도구', '모델 비교', 'OCR 테스트'] as const
type Tab = (typeof TABS)[number]

export default function DevPage() {
  const [isDark, setIsDark] = useState(false)
  const [db, setDb] = useState<DbStatus | null>(null)
  const [tab, setTab] = useState<Tab>('개발 도구')

  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    let active = true
    fetchDbStatus().then(status => {
      if (active) setDb(status)
    }).catch(() => {
      if (active) setDb({ ok: false, label: '', url: '', isProd: false, userEmail: null, tableCount: null })
    })
    return () => { active = false }
  }, [attempt])

  return (
    <div className={isDark ? 'dark' : ''}>
      <div className="min-h-screen bg-background p-4 sm:p-6 text-foreground">
        {/* 헤더 */}
        <div className="mb-6 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h1 className="text-lg font-bold">개발자 도구</h1>
            <p className="text-xs text-muted-foreground">환경 확인 · 모델 비교 · OCR 테스트</p>
          </div>
          <div className="flex items-center gap-2">
            <Link className="inline-flex min-h-11 items-center rounded-xl bg-muted px-3 text-sm font-semibold" href="/notifications?view=templates">알림톡 문구·검수</Link>
            <ActionControl
              aria-pressed={isDark}
              onClick={() => setIsDark(!isDark)}
              className="min-h-11 rounded-lg border border-border px-3 py-1.5 text-xs hover:bg-muted"
            >
              {isDark ? '라이트' : '다크'}
            </ActionControl>
          </div>
        </div>

        {/* 탭 */}
        <div className="mb-6 flex w-fit max-w-full flex-wrap gap-1 rounded-xl border border-border bg-muted/40 p-1">
          {TABS.map((t) => (
            <ActionControl
              key={t}
              aria-pressed={tab === t}
              onClick={() => setTab(t)}
              className={`min-h-11 rounded-lg px-2 py-1.5 text-[13px] sm:px-4 font-medium transition-colors ${
                tab === t
                  ? 'bg-background text-foreground shadow-sm'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              {t}
            </ActionControl>
          ))}
        </div>

        {tab === '모델 비교' && <ModelCompare />}
        {tab === 'OCR 테스트' && <OcrTest />}

        {tab === '개발 도구' && <div className="grid gap-5">

          {/* DB 상태 */}
          <Section title="DB · 세션 상태">
            {db && !db.ok ? (
              <AlertMessage as="div" className="space-y-3 text-sm">
                <p>DB 상태를 확인하지 못했습니다. 로그인과 연결 상태를 확인해 주세요.</p>
                <ActionControl className="min-h-11 rounded-xl border px-4" onClick={() => {
                  setDb(null)
                  setAttempt(value => value + 1)
                }}>다시 확인</ActionControl>
              </AlertMessage>
            ) : db ? (
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-3 [&>:first-child]:shrink-0">
                  <span className="text-xs text-muted-foreground">환경</span>
                  <Badge color={db.isProd ? 'red' : 'green'}>{db.label}</Badge>
                </div>
                <div className="flex items-center justify-between gap-3 [&>:first-child]:shrink-0">
                  <span className="text-xs text-muted-foreground">URL</span>
                  <code className="min-w-0 text-right text-[13px] [overflow-wrap:anywhere] text-foreground">{db.url}</code>
                </div>
                <div className="flex items-center justify-between gap-3 [&>:first-child]:shrink-0">
                  <span className="text-xs text-muted-foreground">로그인</span>
                  <span className="min-w-0 text-right text-[13px] font-medium text-foreground [overflow-wrap:anywhere]">{db.userEmail ?? '미로그인'}</span>
                </div>
                <div className="flex items-center justify-between gap-3 [&>:first-child]:shrink-0">
                  <span className="text-xs text-muted-foreground">class 테이블</span>
                  <Badge color="gray">{db.tableCount === null ? '미확인' : db.tableCount + '개'}</Badge>
                </div>
                {db.isProd && (
                  <p className="rounded-lg bg-red-50 p-2.5 text-xs text-red-600 dark:bg-red-900/20 dark:text-red-400">
                    ⚠ 운영 DB에 연결되어 있습니다. 데이터 수정 시 주의하세요.
                  </p>
                )}
              </div>
            ) : (
              <p role="status" className="text-sm text-muted-foreground">연결 확인 중…</p>
            )}
          </Section>
        </div>}

        <p className="mt-8 text-center text-[13px] text-muted-foreground">개발 환경 전용 도구</p>
      </div>
    </div>
  )
}
