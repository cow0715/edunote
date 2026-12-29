'use client'
import { ActionControl, AlertMessage, ChoiceInput } from '@/components/ui/interaction'
import { Input as FieldInput } from '@/components/ui/input'
import { confirmAction } from '@/components/ui/confirm-action'

import { AutoTextarea } from '../../components/homepage/auto-textarea'
import { HomepageSelect } from '../../components/homepage/homepage-select'
import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, ArrowRight, Check, ChevronDown, Globe2, LockKeyhole, LogOut, MessageCircle, Paperclip, PencilLine, Trash2, X } from 'lucide-react'
import Image from 'next/image'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import s from './ask.module.css'

const api = '/api/homepage/questions'
const board = process.env.NODE_ENV === 'development' ? '/teacher#questions' : 'https://chujihye.pages.dev/#questions'
const contact = process.env.NODE_ENV === 'development' ? '/teacher#contact' : 'https://chujihye.pages.dev/#contact'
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
    <summary>개인정보 처리 안내<ChevronDown size={18} /></summary>
    {(!privacy.url || !privacy.contact) && <p><b>검토용 안내</b> · 운영에 앞서 처리방침과 문의처를 확정할 예정입니다.</p>}
    <p>카카오 계정에서 변환한 식별값으로 작성자를 구분합니다. 질문 게시판 로그인 쿠키는 최대 24시간 유지됩니다. 여기서 로그아웃해도 ‘내 수업’ 로그인은 유지됩니다.</p>
    <p>만 14세 미만 자녀를 대신해 질문하실 때는 보호자 본인 계정을 사용하고 자녀의 이름과 연락처는 적지 마세요.</p>
    <p>질문과 답변은 등록일로부터 1년간 보관합니다. 첨부 사진은 보관 기간이 지나면 삭제합니다.</p>
    <p>공개를 선택한 글은 운영자 승인 후 누구나 제목과 질문 내용, 답변을 볼 수 있습니다. 사진은 공개하지 않습니다. 내 질문에서 공개 동의를 철회하거나 글을 삭제할 수 있습니다. 이미 복사된 내용이나 검색 결과는 남을 수 있습니다.</p>
    <p><a href={privacy.url || '/ask/privacy'} target="_blank" rel="noreferrer">개인정보 처리방침 보기</a></p>
    <p>{privacy.contact ? '개인정보 문의 · ' + privacy.contact : <a href={contact}>문의처 설정 전 · 홈페이지 수강 문의 보기</a>}</p>
  </details>
}

function SignIn({ write, retry, canonicalLogin, canonical }: { write: boolean; retry: boolean; canonicalLogin: boolean; canonical: boolean }) {
  const [eligible, setEligible] = useState(false)
  const login = <Image src="/homepage-view/kakao-login.png" alt="카카오 로그인" width={366} height={90} unoptimized />
  return <section className={s.signIn} aria-label="로그인">
    {retry && <AlertMessage>로그인이 완료되지 않았습니다. 다시 시도해 주세요.</AlertMessage>}
    <label className={s.consent}><ChoiceInput type="checkbox" checked={eligible} onChange={e => setEligible(e.target.checked)} />
      <Check size={15} aria-hidden strokeWidth={3} />만 14세 이상입니다.
    </label>
    {eligible
      ? <a className={s.kakaoLogin} href={(canonicalLogin ? '/api/auth/kakao/login' : canonical ? '/api/auth/ask/login' : '/api/auth/course/login') + '?intent=ask&view=' + (write ? 'write' : 'mine')}>{login}</a>
      : <ActionControl type="button" className={s.kakaoLogin} disabled>{login}</ActionControl>}
    <p>만 14세 미만은 보호자가 대신 질문해 주세요.</p>
  </section>
}

function IntakePaused({ mine }: { mine: string }) {
  return <div className={s.notice}>
    <h2>지금은 새 질문을 받지 않습니다.</h2>
    <Link className={s.action} href={mine}>내 질문<ArrowRight size={17} /></Link>
  </div>
}

function MyQuestion({ q, busy, onAction }: { q: Question; busy: boolean; onAction: (action: RowAction) => void }) {
  const [pending, setPending] = useState<RowAction>()
  const withdraw = pending === 'withdraw'
  return <details onToggle={e => { if (!e.currentTarget.open) setPending(undefined) }}>
    <summary>
      <span>{q.category} · {q.published ? '공개' : q.requested_public ? '공개 신청' : '비공개'} · <b>{q.answer ? '답변 완료' : '답변 대기'}</b></span>
      {q.title}<ChevronDown size={19} />
    </summary>
    <div className={s.question} role="group" aria-label="질문">
      <span aria-hidden="true">Q</span><p>{q.body}</p>
    </div>
    {q.answer && <div className={s.reply} role="group" aria-label="답변">
      <span aria-hidden="true">A</span><p>{q.answer}</p>
    </div>}
    {pending ? <div className={s.confirm}>
      <p>{withdraw ? '공개 동의를 철회할까요? 질문과 답변은 비공개로 유지됩니다.' : '질문과 답변, 첨부 사진을 모두 삭제할까요? 삭제하면 되돌릴 수 없습니다.'}</p>
      <div className={s.actions}>
        <ActionControl type="button" disabled={busy} onClick={() => setPending(undefined)}>취소</ActionControl>
        <ActionControl type="button" disabled={busy} className={withdraw ? '' : s.remove} onClick={() => {
          setPending(undefined)
          onAction(pending)
        }}>{withdraw ? '공개 동의 철회' : '삭제'}</ActionControl>
      </div>
    </div> : <div className={s.actions}>
      {q.requested_public && <ActionControl type="button" disabled={busy} onClick={() => setPending('withdraw')}>공개 동의 철회</ActionControl>}
      <ActionControl type="button" className={s.trash} aria-label="질문 삭제" title="질문 삭제" disabled={busy}
        onClick={() => setPending('delete')}><Trash2 size={19} aria-hidden="true" /></ActionControl>
    </div>}
  </details>
}

type Photo = { name: string; url: string; error: string }

function selectedPhoto(file: File): Photo {
  const error = !['image/jpeg','image/png','image/webp'].includes(file.type)
    ? 'JPG, PNG, WebP 사진만 첨부할 수 있습니다.'
    : !file.size ? '빈 파일입니다.' : file.size > 3 * 1024 * 1024 ? '3MB 이하의 사진을 선택해 주세요.' : ''
  return { name: file.name, url: error ? '' : URL.createObjectURL(file), error }
}

function hasDraft(form: HTMLFormElement | null) {
  if (!form) return false
  const data = new FormData(form)
  const photo = data.get('photo')
  return Boolean(data.get('title') || data.get('body') || (photo instanceof File && photo.size))
}

function QuestionForm({ busy, onCreate }: { busy: boolean; onCreate: (form: HTMLFormElement) => void }) {
  const [category, setCategory] = useState('수업')
  const [visible, setVisible] = useState(false)
  const [photo, setPhoto] = useState<Photo>()
  const picker = useRef<HTMLInputElement>(null)
  useEffect(() => () => {
    if (photo?.url) URL.revokeObjectURL(photo.url)
  }, [photo])

  return <form className={s.composer} autoComplete="off"
    onReset={() => { setCategory('수업'); setVisible(false); setPhoto(undefined) }}
    onSubmit={e => {
      e.preventDefault()
      if (!busy && !photo?.error) onCreate(e.currentTarget)
    }}>
    <div className={s.options}>
      <HomepageSelect plain label="분류" name="category" disabled={busy}
        value={category} onChange={setCategory}
        options={['수업','교재','학습','기타'].map(value => ({value, label:value}))}/>
      <HomepageSelect plain label="공개 설정" name="visibility" disabled={busy} align="end"
        value={visible ? 'public' : 'private'} onChange={v => setVisible(v === 'public')}
        describedBy={visible ? 'publication' : undefined}
        icon={visible ? <Globe2 className={s.publicIcon} size={17} aria-hidden /> : <LockKeyhole size={17} aria-hidden />}
        options={[{value:'private', label:'비공개'}, {value:'public', label:'공개'}]}/>
    </div>
    {visible && <p id="publication" className={s.publication} role="note">
      운영자 검토 후 질문 제목과 내용, 답변을 홈페이지에 공개하는 데 동의합니다.
    </p>}
    <FieldInput className={s.subject} name="title" aria-label="제목" placeholder="제목" required maxLength={120} readOnly={busy} />
    <AutoTextarea name="body" aria-label="질문 내용" placeholder="질문 내용" required maxLength={2500} rows={6} readOnly={busy} />
    <div className={s.attachment}>
      <label className={s.picker}>
        <input type="file" ref={picker} accept="image/jpeg,image/png,image/webp" name="photo" disabled={busy}
          aria-label={photo ? '사진 변경' : '사진 첨부'} aria-describedby={photo?.error ? 'photo-error' : 'photo-info'}
          onChange={e => {
            const file = e.target.files?.[0]
            setPhoto(file ? selectedPhoto(file) : undefined)
          }} />
        {photo?.url
          ? <Image alt="" src={photo.url} unoptimized width={44} height={44} />
          : <Paperclip size={19} aria-hidden />}
        <span>{photo?.name || '사진 첨부'}</span>
      </label>
      {photo && <ActionControl type="button" disabled={busy} aria-label="첨부 사진 삭제" title="첨부 사진 삭제" onClick={() => {
        if (picker.current) {
          picker.current.value = ''
          picker.current.focus()
        }
        setPhoto(undefined)
      }}><X size={20} aria-hidden /></ActionControl>}
      {!photo && <small id="photo-info">비공개 · 최대 3MB</small>}
    </div>
    {photo?.error && <AlertMessage className={s.fileError}  id="photo-error">{photo.error}</AlertMessage>}
    {photo && !photo.error && <p className={s.photoPrivacy} id="photo-info">사진은 비공개입니다. 이름과 연락처는 가려 주세요.</p>}
    <ActionControl className={s.action} disabled={busy || !!photo?.error} type="submit">{busy ? '등록 중…' : '질문 등록'}</ActionControl>
  </form>
}

function questionData(form: HTMLFormElement) {
  const data = new FormData(form)
  const visibility = data.getAll('visibility')
  data.delete('visibility')
  // 구버전도 public 필드가 없을 때만 비공개로 처리한다.
  data.delete('public')
  if (visibility.length === 1 && visibility[0] === 'public') data.set('public', '1')
  return data
}

export function Questions({ privacy = { contact: '', url: '' }, initialView, canonical = false, canonicalLogin = false }: { privacy?: Privacy; initialView?: 'write' | 'mine'; canonical?: boolean; canonicalLogin?: boolean }) {
  const params = useSearchParams()
  const router = useRouter()
  const write = (initialView ?? params.get('view')) === 'write'
  const mine = canonical ? '/ask/mine' : '/ask?view=mine'
  const compose = canonical ? '/ask/write' : '/ask?view=write'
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
  const editor = useRef<HTMLElement>(null)
  const draft = () => hasDraft(editor.current?.querySelector('form') ?? null)

  useEffect(() => {
    if (!write) return
    function warn(event: BeforeUnloadEvent) {
      if (!draft()) return
      event.preventDefault()
      event.returnValue = true
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [write])

  async function canLeave() {
    return !busy && (!write || !draft() || await confirmAction('작성한 질문이 사라집니다. 작성을 그만둘까요?'))
  }

  function refresh(target: Position = page) {
    request.current?.abort()
    setChecking(true)
    setFailed(false)
    setPage({ ...target })
  }

  function goTo(cursors: string[]) {
    setMessage('')
    title.current?.focus({ preventScroll: true })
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
    const url = action.kind === 'logout' ? '/api/homepage/logout' :
      api + id + (action.kind === 'withdraw' ? '/withdraw' : '')
    try {
      const res = await fetch(url, {
        method: action.kind === 'delete' ? 'DELETE' : 'POST',
        headers: { 'X-Homepage': 'ask', 'X-Ask-Nonce': nonce },
        body: action.kind === 'create' ? questionData(action.form) : undefined,
      })
      if (res.status === 401 || res.status === 403) {
        setAccess(undefined)
        setMessage('로그인 정보가 변경되었습니다. 다시 확인해 주세요.')
        refresh({ cursors: [] })
      } else if (res.status === 404 && id) {
        setMessage('해당 질문을 찾을 수 없어 목록을 새로 불러왔습니다.')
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
        router.replace(mine)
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

  return <main className={'learner-app '+s.page}>
    <div className={s.wrap}>
      <header>
        <a href={board}><ArrowLeft size={18} />추지혜 영어</a>
        {nonce && !checking && !failed && <ActionControl type="button" disabled={busy} aria-label="질문 게시판 로그아웃"
          title="질문 게시판 로그아웃" onClick={async () => { if (await canLeave()) void submit({ kind: 'logout' }) }}>
          <LogOut size={20} aria-hidden="true" />
        </ActionControl>}
      </header>
      <h1 ref={title} tabIndex={-1}>질문과 답변</h1>
      <nav aria-label="내 질문 메뉴">
        <Link href={mine} aria-current={!write ? 'page' : undefined} onClick={async event => {
          event.preventDefault()
          if(write && await canLeave()){setMessage('');router.push(mine)}
        }}>내 질문</Link>
        <Link href={compose} aria-current={write ? 'page' : undefined} onClick={event => { if (write || busy) event.preventDefault(); else setMessage('') }}>질문하기</Link>
      </nav>
      {message && <p role="status" className={s.status}>{message}</p>}
      {checking && <p className={s.status} role="status">로그인 확인 중…</p>}
      {!checking && failed && <section className={s.notice}>
        <h2>질문 게시판에 연결할 수 없습니다.</h2>
        <ActionControl className={s.action} type="button" onClick={() => refresh()}>다시 시도</ActionControl>
      </section>}
      <div hidden={checking || failed}>
        {guest && (guest.login ?
          write && guest.canSubmit === false ? <IntakePaused mine={mine} /> :
            <SignIn canonical={canonical} canonicalLogin={canonicalLogin} write={write} retry={params.get('login') === 'retry'} />
          : <section className={s.notice}>
            {write ? <PencilLine size={28} /> : <MessageCircle size={28} />}
            <h2>{write ? '지금은 새 질문을 받지 않습니다.' : '지금은 내 질문을 확인할 수 없습니다.'}</h2>
            <a className={s.action} href={board}>목록으로 돌아가기<ArrowRight size={17} /></a>
          </section>)}
        {session && <div key={session.nonce}>
          <section hidden={write}>
            {!session.rows.length && <div className={s.notice}>
              <h2>작성한 질문이 없습니다.</h2>
              {session.canSubmit !== false && <Link className={s.action} href={compose}>질문하기<ArrowRight size={17} /></Link>}
            </div>}
            {session.rows.map(q => <MyQuestion key={q.id} q={q} busy={busy}
              onAction={kind => submit({ kind, id: q.id })} />)}
            {(page.cursors.length > 0 || session.nextCursor) && <div className={s.pages} role="group" aria-label="질문 목록 페이지">
              <ActionControl aria-label="이전 페이지" disabled={busy || !page.cursors.length} onClick={() => goTo(page.cursors.slice(0,-1))}><ArrowLeft size={19} aria-hidden="true" /></ActionControl>
              <span>{page.cursors.length + 1}페이지</span>
              <ActionControl aria-label="다음 페이지" disabled={busy || !session.nextCursor} onClick={() => {
                if (session.nextCursor) goTo([...page.cursors, session.nextCursor])
              }}><ArrowRight size={19} aria-hidden="true" /></ActionControl>
            </div>}
          </section>
          <section ref={editor} hidden={!write}>
            {session.canSubmit === false ? <IntakePaused mine={mine} /> :
              <QuestionForm busy={busy} onCreate={form => void submit({kind:'create', form})} />}
          </section>
        </div>}
      </div>
      <PrivacyNote privacy={privacy} />
    </div>
  </main>
}
