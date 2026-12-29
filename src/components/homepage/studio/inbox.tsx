import {Input as FieldInput} from '@/components/ui/input'
import { ActionControl, AlertMessage, ChoiceInput } from '@/components/ui/interaction'
import { AutoTextarea } from '../auto-textarea'
import { useConfirmation } from './confirmation'
import { HomepageSelect } from '../homepage-select'
import { useEffect, useId, useRef, useState } from 'react'
import { useSaveNotice } from './save-notice'
import type { SupabaseClient } from '@supabase/supabase-js'
import { Check, ChevronDown, ChevronLeft, ChevronRight, Eye, FileImage, LockKeyhole, RefreshCw, Search, Trash2 } from 'lucide-react'
import type { DemoControls, DemoQuestion } from './demo-types'
import styles from './inbox.module.css'

type Question = DemoQuestion & {answered_at?: string | null}
const columns = 'id,category,title,body,photo,photo_expires_at,requested_public,published,answer,answered_at,created_at'
const pageSize = 20
const states = ['전체', '미답변', '답변 완료'] as const
const visibility = ['공개 상태 전체', '비공개', '공개 동의', '공개 중'] as const

type Filters = {
  state: typeof states[number]
  visibility: typeof visibility[number]
  term: string
  page: number
}
type Props = {
  db: SupabaseClient | null
  drafts: ReturnType<typeof useReplyDrafts>
  demo?: DemoControls
  center?: 'pending'|'done'|'all'
  initialPending?: boolean
  onPendingChange?: (count: number) => void
}
type Change = {answer: string | null; published: boolean} | null
type Result = {rows: Question[]; total: number}
const defaultFilters: Filters = {state: '전체', visibility: '공개 상태 전체', term: '', page: 0}

type ReplyDraft = {source: Question; answer: string; publish: boolean}

function sameQuestion(a: Question, b: Question) {
  return a.id === b.id && a.created_at === b.created_at && a.category === b.category &&
    a.title === b.title && a.body === b.body && a.photo === b.photo &&
    a.requested_public === b.requested_public && a.published === b.published &&
    a.answer === b.answer && a.answered_at === b.answered_at
}

// 메뉴 이동 중에도 유지하되 비공개 초안은 편집 화면의 메모리에만 둔다.
export function useReplyDrafts(db?: SupabaseClient | null) {
  const [entries, setEntries] = useState(() => new Map<string, ReplyDraft>())
  const [session, setSession] = useState(0)
  const [busy, setBusy] = useState(false)
  const [revision, setRevision] = useState(0)
  const dirty = entries.size > 0

  useEffect(() => {
    if (!db) return
    let user: string | null | undefined
    const {data} = db.auth.onAuthStateChange((event, auth) => {
      const next = auth?.user.id ?? null
      if (event === 'SIGNED_OUT' || (user !== undefined && user !== next)) {
        setEntries(new Map())
        setSession(n => n + 1)
      }
      user = next
    })
    return () => data.subscription.unsubscribe()
  }, [db])

  useEffect(() => {
    if (!dirty && !busy) return
    function warn(e: BeforeUnloadEvent) {
      e.preventDefault()
      e.returnValue = ''
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty, busy])

  function discard(id: string) {
    const draft = entries.get(id)
    if (!draft) return
    setEntries(current => {
      if (current.get(id) !== draft) return current
      const next = new Map(current)
      next.delete(id)
      return next
    })
  }

  function edit(q: Question, answer: string, publish: boolean) {
    if (answer === (q.answer ?? '') && publish === q.published) return discard(q.id)
    setEntries(current => new Map(current).set(q.id, {source: q, answer, publish: q.requested_public && publish}))
  }

  return {entries, edit, discard, session, busy, setBusy, revision, refresh: () => setRevision(n => n + 1)}
}

function visibilityOf(q: Question) {
  if (!q.requested_public) return '비공개'
  return q.published ? '공개 중' : '공개 동의'
}

function demoResult(questions: Question[], f: Filters): Result {
  const term = f.term.trim().toLowerCase()
  const rows = questions.filter(q =>
    (f.state === '전체' || (f.state === '미답변') === (q.answer === null)) &&
    (f.visibility === '공개 상태 전체' || f.visibility === visibilityOf(q)) &&
    q.title.toLowerCase().includes(term)
  ).sort((a,b) => Number(!!a.answer) - Number(!!b.answer) || Date.parse(b.created_at) - Date.parse(a.created_at))
  return {rows: rows.slice(f.page * pageSize, (f.page + 1) * pageSize), total: rows.length}
}

async function loadResult(db: SupabaseClient, f: Filters): Promise<Result> {
  let req = db.from('homepage_question').select(columns, {count: 'exact'})
    .order('answered_at', {ascending: false, nullsFirst: true})
    .order('created_at', {ascending: false}).order('id', {ascending: false})
  if (f.state === '미답변') req = req.is('answer', null)
  if (f.state === '답변 완료') req = req.not('answer', 'is', null)
  if (f.visibility === '비공개') req = req.eq('requested_public', false)
  if (f.visibility === '공개 동의') req = req.eq('requested_public', true).eq('published', false)
  if (f.visibility === '공개 중') req = req.eq('published', true)
  const term = f.term.trim().replace(/[\\%_]/g, '\\$&')
  if (term) req = req.ilike('title', '%' + term + '%')
  const {data, count, error} = await req.range(f.page * pageSize, (f.page + 1) * pageSize - 1)
  if (error) throw error
  return {rows: data ?? [], total: count ?? 0}
}

async function updateQuestion(db: SupabaseClient, q: Question, change: Change) {
  if (!change) {
    const res = await fetch('/api/homepage/admin/questions/' + q.id, {
      method: 'DELETE', headers: {'X-Homepage': 'inbox'}, redirect: 'error',
    })
    if (res.status !== 202) throw new Error()
    return true
  }
  // 최신 본문과 공개 동의를 먼저 확인하고, 쓰는 순간에도 기존 답변과 공개 상태를 대조한다.
  const latest = await db.from('homepage_question').select(columns).eq('id', q.id).maybeSingle()
  if (latest.error) throw latest.error
  if (!latest.data || !sameQuestion(q, latest.data)) return false
  let req = db.from('homepage_question')
    .update(change.answer === q.answer ? {published: change.published} :
      {...change, answered_at: change.answer ? new Date().toISOString() : null})
    .eq('id', q.id).eq('requested_public', q.requested_public).eq('published', q.published)
  req = q.answer === null ? req.is('answer', null) : req.eq('answer', q.answer)
  const {error, data} = await req.select('id')
  if (error) throw error
  return !!data?.length
}

function Reply({q, demo, drafts, onChange}: {
  q: Question
  demo: boolean
  drafts: Props['drafts']
  onChange: (change: Change) => Promise<void>
}) {
  const fieldId = useId()
  const { ask, confirmation } = useConfirmation()
  const draft = drafts.entries.get(q.id)
  const stale = draft && !sameQuestion(draft.source, q)
  const answer = draft?.answer ?? q.answer ?? ''
  const publish = !stale && (draft?.publish ?? q.published)
  const text = answer.trim()
  const canPublish = q.requested_public && publish
  const saveLabel = !q.answer ? '답변 등록' : q.published === canPublish ? '답변 수정' : canPublish ? '공개 승인' : '공개 중단'
  const now = new Date().getTime()
  const date = new Date(Date.parse(q.created_at) + 9 * 3600000).toISOString().slice(0,10).replaceAll('-', '.')
  return <details className={styles.item}>
    <summary className={styles.row}>
      {q.answer
        ? <span className={styles.answered}><Check size={15}/>답변 완료</span>
        : <span className={styles.pending}>미답변</span>}
      <span className={styles.category}>{q.category}</span>
      <strong className={styles.title}>{q.title}{draft && <small className={styles.draft}>초안 있음</small>}</strong>
      <span className={styles.visibility}>
        {!q.requested_public ? <LockKeyhole size={14}/> : q.published ? <Eye size={15}/> : null}
        {visibilityOf(q)}
      </span>
      <time dateTime={q.created_at}>{date}</time>
      <ChevronDown className={styles.chevron} size={18} aria-hidden/>
    </summary>
    <div className={styles.detail}>
      {confirmation}
      <p className={styles.question}>{q.body}</p>
      {q.photo && (q.photo_expires_at && Date.parse(q.photo_expires_at) > now
        ? demo ? <small>예시 사진은 제공하지 않습니다.</small>
          : <a className={styles.photo} target="_blank" rel="noopener noreferrer" href={'/api/homepage/admin/questions/' + q.id + '/photo'}>
            <FileImage size={17}/>첨부 사진 보기 ↗
          </a>
        : <small>사진 보관 기간이 지났습니다.</small>)}
      {stale && <div className={styles.conflict}>
        <AlertMessage>질문이나 답변, 공개 상태가 변경됐습니다.</AlertMessage>
        {q.answer && <p>현재 답변<br/>{q.answer}</p>}
      </div>}
      <form className={styles.form} onSubmit={e => {
        e.preventDefault()
        if (stale || !text) return
        const save = () => void onChange({answer: text, published: canPublish})
        if (canPublish) return ask({
          title: '질문과 답변을 홈페이지에 공개할까요?',
          detail: '개인정보, 성적, 반별 과제가 포함된 경우 비공개로 답변해 주세요.',
          action: '공개', onConfirm: save,
        })
        save()
      }}>
        <div>
          <div className={styles.answerLabel}>
            <label htmlFor={fieldId}>{stale ? '이전 초안' : '답변'}</label>
            <span>{answer.length.toLocaleString()} / 4,000</span>
            {draft && <ActionControl type="button" onClick={() => {
              ask({ title: '작성 중인 답변을 버릴까요?', action: '버리기', destructive: true, onConfirm: () => drafts.discard(q.id) })
            }}>초안 버리기</ActionControl>}
          </div>
          <AutoTextarea id={fieldId} rows={4} required maxLength={4000} value={answer} readOnly={!!stale}
            onChange={e => drafts.edit(q, e.target.value, publish)} placeholder="답변 입력"/>
        </div>
        {stale ? <ActionControl type="button" onClick={() => drafts.edit(q,
          answer === (draft.source.answer ?? '') ? (q.answer ?? '') : answer, false
        )}>초안 이어 쓰기</ActionControl> : <>
          {q.requested_public
            ? <label className={styles.approval}>
              <ChoiceInput type="checkbox" checked={publish} onChange={e => drafts.edit(q, answer, e.target.checked)}/>
              질문과 답변 공개 승인
              <span>작성자 동의 완료 · 첨부 사진 비공개</span>
            </label>
            : <span className={styles.private}><LockKeyhole size={15}/>공개 미동의 · 비공개 답변만 가능</span>}
          <div className={styles.actions}>
            <ActionControl type="button" className={styles.remove} onClick={() => {
              ask({
                title: q.answer ? '질문과 답변을 삭제할까요?' : '질문을 삭제할까요?',
                detail: '삭제한 글은 복구할 수 없습니다.', action: '삭제', destructive: true,
                onConfirm: () => void onChange(null),
              })
            }}><Trash2 size={15}/>질문 삭제</ActionControl>
            {q.answer && <ActionControl type="button" onClick={() => {
              ask({
                title: '답변을 회수할까요?', detail: '답변이 사라지고 미답변 상태로 돌아갑니다.',
                action: '회수', destructive: true, onConfirm: () => void onChange({answer: null, published: false}),
              })
            }}>답변 회수</ActionControl>}
            <ActionControl type="submit" className="primary"
              disabled={!text || (text === q.answer && canPublish === q.published)}>{saveLabel}</ActionControl>
          </div>
        </>}
      </form>
    </div>
  </details>
}

export function Inbox({db, drafts, ...props}: Props) {
  return <QuestionList key={drafts.session} db={db} drafts={drafts} {...props}/>
}

function QuestionList({db, demo, drafts, initialPending, onPendingChange, center}: Props) {
  const [f, setFilters] = useState<Filters>({...defaultFilters, state: center==='done'?'답변 완료':center==='pending'||initialPending ? '미답변' : '전체'})
  const {busy, setBusy, revision, refresh} = drafts
  const [loaded, setLoaded] = useState<{filters: Filters; revision: number; result: Result | null}>()
  const [message, setMessage] = useState('')
  const { notify, toast } = useSaveNotice()
  const [pending, setPending] = useState<number>()
  const heading = useRef<HTMLHeadingElement>(null)
  const questions = demo?.questions
  const result = questions ? demoResult(questions, f) : loaded?.filters === f ? loaded.result : undefined
  const loading = !demo && (loaded?.filters !== f || loaded.revision !== revision)

  useEffect(() => {
    if (!db || questions) return
    let active = true
    const timer = setTimeout(() => {
      loadResult(db, f).then(
        result => { if (active) setLoaded({filters: f, revision, result}) },
        () => { if (active) setLoaded({filters: f, revision, result: null}) }
      )
    }, f.term ? 200 : 0)
    return () => { active = false; clearTimeout(timer) }
  }, [db, questions, f, revision])

  useEffect(() => {
    let active = true
    async function countPending() {
      let total
      if (questions) total = questions.filter(q => !q.answer).length
      else if (db) {
        const {count, error} = await db.from('homepage_question').select('id', {head: true, count: 'exact'}).is('answer', null)
        if (error) return
        total = count ?? 0
      } else return
      if (active) {
        setPending(total)
        onPendingChange?.(total)
      }
    }
    void countPending()
    return () => { active = false }
  }, [db, questions, revision, onPendingChange])

  function filter(next: Partial<Filters>) {
    setMessage('')
    setFilters({...f, page: 0, ...next})
    if (next.page !== undefined && f.page !== next.page) {
      heading.current?.focus({preventScroll: true})
      heading.current?.scrollIntoView?.({block: 'start'})
    }
  }

  async function change(q: Question, next: Change) {
    if (busy || (!db && !demo)) return
    setBusy(true)
    notify('')
    setMessage('처리 중…')
    try {
      if (demo) {
        await demo.changeQuestions(next
          ? demo.questions.map(row => row.id === q.id ? {...row, ...next} : row)
          : demo.questions.filter(row => row.id !== q.id))
      } else if (db && !await updateQuestion(db, q, next)) {
        refresh()
        setMessage('질문 상태가 바뀌었습니다. 최신 내용을 확인해 주세요.')
        return
      }
      window.dispatchEvent(new Event('question-count-change'))
      drafts.discard(q.id)
      if (result?.rows.length === 1 && f.page && (!next ||
        (f.state !== '전체' && !!q.answer !== !!next.answer) ||
        (f.visibility !== '공개 상태 전체' && q.published !== next.published))) {
        setFilters({...f, page: f.page - 1})
      }
      refresh()
      setMessage('')
      notify(!next ? '질문을 삭제했습니다.' : !next.answer ? '답변을 회수했습니다.' :
        next.published ? '질문과 답변을 공개했습니다.' : '비공개 답변을 저장했습니다.')
    } catch (error) {
      setMessage(demo && error instanceof Error && error.message ? error.message : '저장하지 못했습니다. 다시 시도해 주세요.')
    } finally {
      setBusy(false)
    }
  }

  return <section className={styles.inbox} aria-label="질문 관리">
    {toast}
    <div className={styles.header}>
      <h2 ref={heading} tabIndex={-1}>{center?'홈페이지 Q&A':'질문 관리'}
        {result && <small className={styles.total} aria-live="polite">{result.total}건</small>}
        {drafts.entries.size > 0 && <small>초안 {drafts.entries.size}</small>}
      </h2>
      {!center&&<ActionControl type="button" disabled={busy || loading} onClick={() => { setMessage(''); refresh() }}>
        <RefreshCw size={15}/>새로고침
      </ActionControl>}
    </div>
    <div className={styles.toolbar} inert={busy}>
      {(!center||center==='all')&&<div className={styles.tabs} role="group" aria-label="답변 상태">
        {states.map(state => <ActionControl type="button" key={state} aria-pressed={f.state === state} onClick={() => filter({state})}>
          {state}{state === '미답변' && pending !== undefined && <span>{pending}</span>}
        </ActionControl>)}
      </div>}
      <HomepageSelect label="공개 상태" value={f.visibility} onChange={value => filter({visibility:value as Filters['visibility']})}
        options={visibility.map(value => ({value, label:value}))}/>
      <label className={styles.search}>
        <Search size={17} aria-hidden/>
        <FieldInput type="search" aria-label="질문 제목 검색" placeholder="제목 검색" value={f.term} onChange={e => filter({term: e.target.value})}/>
      </label>
    </div>
    <p className={styles.notice} role="status">{loading ? '질문을 불러오는 중입니다.' : !result ? '질문을 불러오지 못했습니다. 새로고침해 주세요.' : message}</p>
    {result && <div inert={busy || loading}>
      <div className={styles.columns} aria-hidden>
        <span>답변 상태</span><span>분류</span><span>질문 제목 · {result.total}건</span><span>공개 상태</span><span>등록일</span>
      </div>
      {result.rows.map(q => <Reply key={q.id} q={q} drafts={drafts} demo={!!demo} onChange={next => change(q, next)}/>)}
      {!result.rows.length && <div className={styles.empty}>
        {f.term || f.page || ((!center||center==='all')&&f.state !== '전체') || f.visibility !== defaultFilters.visibility ? <>
          <p>조건에 맞는 질문이 없습니다.</p>
          <ActionControl type="button" onClick={() => filter({...defaultFilters,...(center&&center!=='all'?{state:f.state}:{})})}>{center?'검색 조건 초기화':'전체 질문 보기'}</ActionControl>
        </> : <p>{center==='pending'?'미답변 홈페이지 질문이 없습니다.':center==='done'?'답변 완료한 홈페이지 질문이 없습니다.':'아직 등록된 질문이 없습니다.'}</p>}
      </div>}
      {result.total > pageSize && <div className={styles.pages}>
        <ActionControl type="button" disabled={!f.page} onClick={() => filter({page: f.page - 1})}><ChevronLeft size={16}/>이전</ActionControl>
        {f.page + 1} / {Math.ceil(result.total / pageSize)}
        <ActionControl type="button" disabled={(f.page + 1) * pageSize >= result.total} onClick={() => filter({page: f.page + 1})}>다음<ChevronRight size={16}/></ActionControl>
      </div>}
    </div>}
  </section>
}
