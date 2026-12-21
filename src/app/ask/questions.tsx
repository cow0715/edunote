'use client'

import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, ArrowRight, ChevronDown, LockKeyhole, LogOut, MessageCircle, PencilLine } from 'lucide-react'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import s from './ask.module.css'

const api = '/api/homepage/questions'
const board = process.env.NODE_ENV === 'development' ? '/teacher#questions' : 'https://chujihye.com/#questions'
const contact = process.env.NODE_ENV === 'development' ? '/teacher#contact' : 'https://chujihye.com/#contact'
type Privacy = { contact: string; url: string }
type Question = {
  id: string; category: string; title: string; body: string; answer: string | null
  requested_public: boolean; published: boolean
}
type Session = { rows: Question[]; nonce: string; canSubmit: boolean; nextCursor: string | null }
type Guest = { login: boolean; canSubmit?: boolean; logoutNonce?: string }
type Access = Session | Guest
type Position = { cursors: string[]; account?: string }
type RowAction = 'withdraw' | 'delete'
type Action = { kind: 'create'; form: HTMLFormElement } | { kind: 'logout' } | { kind: RowAction; id: string }

function PrivacyNote({ privacy }: { privacy: Privacy }) {
  return <details className={s.policy}>
    <summary>개인정보 처리 안내 및 문의<ChevronDown size={18} /></summary>
    {(!privacy.url || !privacy.contact) && <p><b>검토용 안내</b> · 운영에 앞서 처리방침과 문의처를 확정할 예정입니다.</p>}
    <p>카카오 계정에서 변환한 식별값으로 작성자를 구분하고, 이 기기에 질문 로그인용 쿠키를 24시간 저장합니다. 질문 게시판에서 로그아웃해도 내 수업 로그인은 유지됩니다.</p>
    <p>질문과 답변은 등록일로부터 1년간 보관합니다. 첨부 사진은 공개하지 않습니다.</p>
    <p>공개 동의는 선택입니다. 운영자가 승인하면 누구나 제목과 질문 내용, 답변을 볼 수 있습니다. 내 질문에서 공개 동의를 철회하거나 글을 삭제할 수 있습니다. 이미 복사된 내용이나 검색 결과는 남을 수 있습니다.</p>
    <p><a href={privacy.url || '/ask/privacy'} target="_blank" rel="noreferrer">개인정보 처리방침 보기</a></p>
    <p>{privacy.contact ? '개인정보 문의 · ' + privacy.contact : <a href={contact}>문의처 설정 전 · 홈페이지 수강 문의 보기</a>}</p>
  </details>
}

function SignIn({ write, retry, canonical }: { canonical:boolean; write: boolean; retry: boolean }) {
  const [eligible, setEligible] = useState(false)
  return <section className={s.notice}>
    <LockKeyhole size={28} />
    <h2>{write ? '카카오로 로그인하고 질문을 남겨 주세요.' : '질문을 남긴 카카오 계정으로 로그인해 주세요.'}</h2>
    <p>{retry ? '로그인이 완료되지 않았습니다. 다시 시도해 주세요.' :
      write ? '수강 등록 전에도 질문할 수 있어요. 작성한 질문은 기본으로 비공개입니다.' : '내 질문과 선생님의 답변을 여기서 확인할 수 있어요.'}</p>
    <p>질문을 구분하기 위해 변환한 카카오 계정 식별값과 24시간 로그인 쿠키를 사용합니다.</p>
    <p>만 14세 미만이면 보호자가 본인 계정으로 자녀의 이름과 연락처 등 개인정보를 빼고 문의해 주세요.</p>
    <label className={s.consent}><input type="checkbox" checked={eligible} onChange={e => setEligible(e.target.checked)} />만 14세 이상입니다.</label>
    {eligible
      ? <a className={s.action} href={(canonical?'/api/auth/kakao/login':'/api/auth/course/login')+'?intent=ask&view=' + (write ? 'write' : 'mine')}><MessageCircle size={18} />카카오 로그인</a>
      : <button className={s.action} disabled><MessageCircle size={18} />카카오 로그인</button>}
  </section>
}

function IntakePaused({canonical}:{canonical:boolean}) {
  return <div className={s.notice}>
    <h2>지금은 새 질문을 받지 않습니다.</h2>
    <Link className={s.action} href={canonical?"/ask/mine":"/ask?view=mine"}>내 질문 확인<ArrowRight size={17} /></Link>
  </div>
}

function MyQuestion({ q, busy, onAction }: { q: Question; busy: boolean; onAction: (action: RowAction) => void }) {
  const [pending, setPending] = useState<RowAction>()
  const withdraw = pending === 'withdraw'
  return <details onToggle={e => { if (!e.currentTarget.open) setPending(undefined) }}>
    <summary>
      <span>{q.category} · {q.published ? '공개' : q.requested_public ? '비공개 (공개 동의함)' : '비공개'} · <b>{q.answer ? '답변 완료' : '답변 대기'}</b></span>
      {q.title}<ChevronDown size={19} />
    </summary>
    <p>{q.body}</p>
    {q.answer && <div className={s.reply}><b>선생님 답변</b><p>{q.answer}</p></div>}
    {pending ? <div className={s.confirm}>
      <p>{withdraw ? '공개 동의를 철회할까요? 질문과 답변은 비공개로 유지됩니다.' : '질문과 답변, 첨부 사진을 모두 삭제할까요? 삭제하면 되돌릴 수 없습니다.'}</p>
      <div className={s.actions}>
        <button type="button" disabled={busy} onClick={() => setPending(undefined)}>취소</button>
        <button type="button" disabled={busy} className={withdraw ? '' : s.remove} onClick={() => {
          setPending(undefined)
          onAction(pending)
        }}>{withdraw ? '철회 확정' : '삭제 확정'}</button>
      </div>
    </div> : <div className={s.actions}>
      {q.requested_public && <button type="button" disabled={busy} onClick={() => setPending('withdraw')}>공개 동의 철회</button>}
      <button type="button" className={s.remove} disabled={busy} onClick={() => setPending('delete')}>질문 삭제</button>
    </div>}
  </details>
}

export function Questions({ privacy = { contact: '', url: '' },canonical=false,initialView }: { privacy?: Privacy;canonical?:boolean;initialView?:string }) {
  const params = useSearchParams()
  const router = useRouter()
  const write = (canonical?initialView:params.get('view')) === 'write'
  const [access, setAccess] = useState<Access>()
  const [checking, setChecking] = useState(true)
  const [failed, setFailed] = useState(false)
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const [page, setPage] = useState<Position>({ cursors: [] })
  const session = access && 'rows' in access ? access : null
  const guest = access && 'login' in access ? access : null
  const nonce = session?.nonce || guest?.logoutNonce
  const request = useRef<AbortController | null>(null)
  const title = useRef<HTMLHeadingElement>(null)

  function refresh(target: Position = page) {
    request.current?.abort()
    setChecking(true)
    setFailed(false)
    setPage({ ...target })
  }

  function goTo(cursors: string[]) {
    setMessage('')
    title.current?.scrollIntoView?.()
    refresh({ cursors, account: session?.nonce })
  }

  useEffect(() => {
    // Cursors live in memory only. Never retain another account's page or form.
    const read = async () => {
      request.current?.abort()
      const controller = new AbortController()
      request.current = controller
      const cursor = page.cursors.at(-1)
      try {
        const res = await fetch(cursor ? api + '?cursor=' + encodeURIComponent(cursor) : api, {
          cache: 'no-store', signal: controller.signal,
        })
        if (controller.signal.aborted) return
        if (!res.ok) {
          if (res.status === 401 || res.status === 403) setAccess(undefined)
          if (cursor && [400, 401, 403].includes(res.status)) {
            setPage({ cursors: [] })
            controller.abort()
            return
          }
          throw new Error()
        }
        const data = await res.json()
        if (controller.signal.aborted) return
        if (typeof data.login === 'boolean') setAccess(data)
        else if (Array.isArray(data.rows) && typeof data.nonce === 'string' && data.nonce) setAccess(data)
        else throw new Error()
        if (cursor && (page.account !== data.nonce || !data.rows.length)) {
          if (page.account !== data.nonce) setAccess(undefined)
          setPage({ cursors: [] })
          controller.abort()
          return
        }
        setFailed(false)
      } catch {
        if (!controller.signal.aborted) setFailed(true)
      } finally {
        if (!controller.signal.aborted) setChecking(false)
      }
    }
    const hide = () => {
      request.current?.abort()
      setChecking(true)
      setMessage('')
    }
    const onVisible = () => {
      if (document.hidden) hide()
      else void read()
    }
    const onShow = (e: PageTransitionEvent) => { if (e.persisted) void read() }
    void read()
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('pagehide', hide)
    window.addEventListener('pageshow', onShow)
    return () => {
      request.current?.abort()
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('pagehide', hide)
      window.removeEventListener('pageshow', onShow)
    }
  }, [page])

  async function submit(action: Action) {
    if (!nonce || busy || checking || failed) return
    setBusy(true)
    setMessage('')
    const id = 'id' in action ? '/' + encodeURIComponent(action.id) : ''
    const url = action.kind === 'logout' ? (canonical?'/api/auth/logout':'/api/homepage/logout') :
      api + id + (action.kind === 'withdraw' ? '/withdraw' : '')
    try {
      const res = await fetch(url, {
        method: action.kind === 'delete' ? 'DELETE' : 'POST',
        headers: { 'X-Homepage': 'ask', 'X-Ask-Nonce': nonce },
        body: action.kind === 'create' ? new FormData(action.form) : undefined,
      })
      if (res.status === 401 || res.status === 403) {
        setAccess(undefined)
        setMessage('로그인 정보가 변경되었습니다. 다시 확인해 주세요.')
        refresh({ cursors: [] })
      } else if (res.status === 404 && id) {
        setMessage('질문이 더 이상 존재하지 않아 목록을 갱신했습니다.')
        refresh()
      } else if (!res.ok) {
        const { error } = await res.json()
        setMessage(error || '처리하지 못했습니다. 다시 시도해 주세요.')
      } else if (action.kind === 'logout') {
        setAccess(undefined)
        setMessage('질문 게시판에서 로그아웃했습니다.')
        refresh({ cursors: [] })
      } else if (action.kind === 'create') {
        action.form.reset()
        setMessage('질문을 등록했습니다.')
        router.replace(canonical?'/ask/mine':'/ask?view=mine')
        refresh({ cursors: [] })
      } else {
        setMessage(action.kind === 'withdraw' ? '공개 동의를 철회했습니다.' : '질문 삭제를 접수했습니다.')
        const last = action.kind === 'delete' && session?.rows.length === 1
        refresh(last ? { ...page, cursors: page.cursors.slice(0, -1) } : page)
      }
    } catch {
      setMessage('연결이 끊겼습니다. 처리 결과를 확인한 뒤 다시 시도해 주세요.')
    } finally {
      setBusy(false)
    }
  }

  return <main className={s.page}>
    <div className={s.wrap}>
      <header>
        <a href={canonical?"/#questions":board}><ArrowLeft size={18} />추지혜 영어</a>
        {nonce && !checking && !failed && <button type="button" disabled={busy} onClick={() => submit({ kind: 'logout' })}>
          <LogOut size={16} />질문 로그아웃
        </button>}
      </header>
      <h1 ref={title}>학습 Q&amp;A</h1>
      <nav aria-label="내 질문 메뉴">
        <Link href={canonical?"/ask/mine":"/ask?view=mine"} aria-current={!write ? 'page' : undefined} onClick={() => setMessage('')}>내 질문 확인</Link>
        <Link href={canonical?"/ask/write":"/ask?view=write"} aria-current={write ? 'page' : undefined} onClick={() => setMessage('')}>질문하기</Link>
      </nav>
      {message && <p role="status" className={s.status}>{message}</p>}
      {checking && <p className={s.status} role="status">로그인 상태를 확인하고 있습니다.</p>}
      {!checking && failed && <section className={s.notice}>
        <h2>질문 게시판에 연결할 수 없습니다.</h2>
        <button className={s.action} type="button" onClick={() => refresh()}>다시 시도</button>
      </section>}
      <div hidden={checking || failed}>
        {guest && (guest.login ?
          write && guest.canSubmit === false ? <IntakePaused canonical={canonical} /> :
            <SignIn canonical={canonical} key={String(write)} write={write} retry={params.get('login') === 'retry'} />
          : <section className={s.notice}>
            {write ? <PencilLine size={28} /> : <MessageCircle size={28} />}
            <h2>{write ? '질문 접수를 준비하고 있어요.' : '내 질문 확인을 준비하고 있어요.'}</h2>
            <p>{write ? '지금은 공개된 질문과 답변을 먼저 살펴보세요.' : '공개된 질문과 답변은 로그인 없이 볼 수 있어요.'}</p>
            <a className={s.action} href={canonical?"/#questions":board}>공개 학습 Q&amp;A 보기<ArrowRight size={17} /></a>
          </section>)}
        {session && <div key={session.nonce}>
          <section hidden={write}>
            {!session.rows.length && <div className={s.notice}>
              <h2>아직 작성한 질문이 없어요.</h2>
              {session.canSubmit !== false && <Link className={s.action} href={canonical?"/ask/write":"/ask?view=write"}>첫 질문 남기기<ArrowRight size={17} /></Link>}
            </div>}
            {session.rows.map(q => <MyQuestion key={q.id} q={q} busy={busy}
              onAction={kind => submit({ kind, id: q.id })} />)}
            {(page.cursors.length > 0 || session.nextCursor) && <div className={s.pages} role="group" aria-label="질문 목록 페이지">
              <button disabled={busy || !page.cursors.length} onClick={() => goTo(page.cursors.slice(0,-1))}><ArrowLeft size={16} /> 이전</button>
              <span>{page.cursors.length + 1}페이지</span>
              <button disabled={busy || !session.nextCursor} onClick={() => {
                if (session.nextCursor) goTo([...page.cursors, session.nextCursor])
              }}>다음 <ArrowRight size={16} /></button>
            </div>}
          </section>
          <section hidden={!write}>
            {session.canSubmit === false ? <IntakePaused canonical={canonical} /> :
              <form autoComplete="off" onSubmit={e => { e.preventDefault(); void submit({ kind:'create', form:e.currentTarget }) }}>
                <label>분류<select name="category">{['학습','교재','수업','기타'].map(k => <option key={k}>{k}</option>)}</select></label>
                <label>제목<input name="title" required maxLength={120} placeholder="궁금한 내용을 한 줄로 적어 주세요." /></label>
                <label>질문 내용<textarea name="body" required maxLength={2500} rows={6}
                  placeholder="이름, 연락처, 학교 등 개인 정보는 글과 사진에서 지워 주세요." /></label>
                <label>사진 한 장 <span>선택 · JPG, PNG, WebP · 최대 3MB</span>
                  <input type="file" accept="image/jpeg,image/png,image/webp" name="photo" />
                </label>
                <p>질문과 답변은 등록 후 1년간 보관합니다. 첨부 사진은 공개하지 않습니다.</p>
                <label className={s.consent}><input type="checkbox" name="public" value="1" />
                  [선택] 운영자 검토 후 질문 제목과 내용, 답변을 홈페이지에 공개하는 데 동의합니다.</label>
                <button className={s.action} disabled={busy} type="submit">{busy ? '처리 중…' : '질문 등록'}</button>
              </form>}
          </section>
        </div>}
      </div>
      <PrivacyNote privacy={privacy} />
    </div>
  </main>
}
