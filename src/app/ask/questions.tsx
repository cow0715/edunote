'use client'

import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, ArrowRight, ChevronDown, LockKeyhole, LogOut, MessageCircle, PencilLine } from 'lucide-react'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import s from './ask.module.css'

const api = '/api/homepage/questions'
const board = process.env.NODE_ENV === 'development' ? '/teacher#questions' : 'https://chujihye.pages.dev/#questions'
type Question = { id: string; category: string; title: string; body: string; answer: string | null; published: boolean }
type Session = { rows: Question[]; nonce: string; canSubmit: boolean }
type Access = Session | { login: boolean }

export function Questions() {
  const params = useSearchParams()
  const router = useRouter()
  const write = params.get('view') === 'write'
  const view = write ? 'write' : 'mine'
  const [access, setAccess] = useState<Access>()
  const [checking, setChecking] = useState(true)
  const [failed, setFailed] = useState(false)
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const [version, setVersion] = useState(0)
  const session = access && 'rows' in access ? access : null
  const request = useRef<AbortController | null>(null)

  function refresh() {
    setChecking(true)
    setFailed(false)
    setVersion(v => v + 1)
  }

  useEffect(() => {
    // Hide private content on tab switch. A new nonce remounts the form without the previous account's draft.
    const read = async () => {
      request.current?.abort()
      const controller = new AbortController()
      request.current = controller
      try {
        const res = await fetch(api, { cache: 'no-store', signal: controller.signal })
        if (!res.ok) {
          if (res.status === 401 || res.status === 403) setAccess(undefined)
          throw new Error()
        }
        const data = await res.json()
        if (controller.signal.aborted) return
        if (typeof data.login === 'boolean') setAccess({ login: data.login })
        else if (Array.isArray(data.rows) && typeof data.nonce === 'string' && data.nonce) setAccess(data)
        else throw new Error()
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
  }, [version])

  async function submit(form?: HTMLFormElement) {
    if (!session || busy || checking || failed) return
    setBusy(true)
    setMessage('')
    try {
      const res = await fetch(form ? api : '/api/homepage/logout', {
        method: 'POST',
        headers: { 'X-Homepage': 'ask', 'X-Ask-Nonce': session.nonce },
        body: form ? new FormData(form) : undefined,
      })
      if (res.status === 401 || res.status === 403) {
        request.current?.abort()
        setAccess(undefined)
        setMessage('로그인 정보가 변경되었습니다. 다시 확인해 주세요.')
        refresh()
      } else if (!res.ok) {
        const { error } = await res.json()
        setMessage(error || '처리하지 못했습니다. 다시 시도해 주세요.')
      } else {
        request.current?.abort()
        if (form) {
          form.reset()
          setMessage('질문을 등록했습니다.')
          router.replace('/ask?view=mine')
        } else {
          setAccess(undefined)
          setMessage('질문 게시판에서 로그아웃했습니다.')
        }
        refresh()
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
        <a href={board}><ArrowLeft size={18} />추지혜 영어</a>
        {session && !checking && !failed && <button type="button" disabled={busy} onClick={() => submit()}>
          <LogOut size={16} />질문 로그아웃
        </button>}
      </header>
      <h1>학습 Q&amp;A</h1>
      <nav aria-label="내 질문 메뉴">
        <Link href="/ask?view=mine" aria-current={!write ? 'page' : undefined} onClick={() => setMessage('')}>내 질문 확인</Link>
        <Link href="/ask?view=write" aria-current={write ? 'page' : undefined} onClick={() => setMessage('')}>질문하기</Link>
      </nav>
      {checking && <p className={s.status} role="status">로그인 상태를 확인하고 있습니다.</p>}
      {!checking && failed && <section className={s.notice}>
        <h2>질문 게시판에 연결할 수 없습니다.</h2>
        <button className={s.action} type="button" onClick={refresh}>다시 시도</button>
      </section>}
      <div hidden={checking || failed}>
        {access && 'login' in access && <section className={s.notice}>
          {access.login ? <>
            <LockKeyhole size={28} />
            <h2>{write ? '카카오로 로그인하고 질문을 남겨 주세요.' : '질문을 남긴 카카오 계정으로 로그인해 주세요.'}</h2>
            <p>{params.get('login') === 'retry' ? '로그인이 완료되지 않았습니다. 다시 시도해 주세요.' :
              write ? '수강 등록 전에도 질문할 수 있어요. 작성한 질문은 기본으로 비공개입니다.' : '내 질문과 선생님의 답변을 여기서 확인할 수 있어요.'}</p>
            <a className={s.action} href={'/api/auth/course/login?intent=ask&view=' + view}>
              <MessageCircle size={18} />카카오 로그인
            </a>
          </> : <>
            {write ? <PencilLine size={28} /> : <MessageCircle size={28} />}
            <h2>{write ? '질문 접수를 준비하고 있어요.' : '내 질문 확인을 준비하고 있어요.'}</h2>
            <p>{write ? '지금은 공개된 질문과 답변을 먼저 살펴보세요.' : '공개된 질문과 답변은 로그인 없이 볼 수 있어요.'}</p>
            <a className={s.action} href={board}>공개 학습 Q&amp;A 보기<ArrowRight size={17} /></a>
          </>}
        </section>}
        {session && <div key={session.nonce}>
          <section hidden={write}>
            {!session.rows.length && <div className={s.notice}>
              <h2>아직 작성한 질문이 없어요.</h2>
              {session.canSubmit !== false && <Link className={s.action} href="/ask?view=write">첫 질문 남기기<ArrowRight size={17} /></Link>}
            </div>}
            {session.rows.map(q => <details key={q.id}>
              <summary>
                <span>{q.category} · {q.published ? '공개' : '비공개'} · <b>{q.answer ? '답변 완료' : '답변 대기'}</b></span>
                {q.title}<ChevronDown size={19} />
              </summary>
              <p>{q.body}</p>
              {q.answer && <div className={s.reply}><b>선생님 답변</b><p>{q.answer}</p></div>}
            </details>)}
          </section>
          <section hidden={!write}>
            {session.canSubmit === false ? <div className={s.notice}>
              <h2>지금은 새 질문을 받지 않습니다.</h2>
              <Link className={s.action} href="/ask?view=mine">내 질문 확인<ArrowRight size={17} /></Link>
            </div> :
              <form autoComplete="off" onSubmit={e => { e.preventDefault(); void submit(e.currentTarget) }}>
                <label>분류<select name="category">{['학습','교재','수업','기타'].map(k => <option key={k}>{k}</option>)}</select></label>
                <label>제목<input name="title" required maxLength={120} placeholder="궁금한 내용을 한 줄로 적어 주세요." /></label>
                <label>질문 내용<textarea name="body" required maxLength={2500} rows={6}
                  placeholder="이름, 연락처, 학교 등 개인 정보는 글과 사진에서 지워 주세요." /></label>
                <label>사진 한 장 <span>선택 · JPG, PNG, WebP · 최대 3MB</span>
                  <input type="file" accept="image/jpeg,image/png,image/webp" name="photo" />
                </label>
                <p>작성자 확인을 위해 변환한 계정 식별값과 질문, 첨부 사진을 저장합니다. 사진은 공개하지 않습니다.</p>
                <label className={s.consent}><input type="checkbox" name="public" value="1" />
                  [선택] 운영자 검토 후 질문 제목과 내용, 답변을 홈페이지에 공개하는 데 동의합니다.</label>
                <button className={s.action} disabled={busy} type="submit">{busy ? '처리 중…' : '질문 등록'}</button>
              </form>}
          </section>
        </div>}
      </div>
      {message && <p role="status" className={s.status}>{message}</p>}
    </div>
  </main>
}
