'use client'

import { useEffect, useRef, useState } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { layouts, type Layout, block, persist, reorder, homepageUrl, sampleWarning, type Block, type Images, type Snapshot } from './model'
import { BodyField } from './body-field'
import type { Editing } from './site'
import { Landing } from './landing'

async function compress(file: File) {
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || file.size > 15 * 1024 * 1024) {
    throw new Error('15MB 이하의 JPG, PNG 또는 WebP 파일을 선택해 주세요.')
  }
  const bitmap = await createImageBitmap(file)
  try {
    const scale = Math.min(1, 2000 / bitmap.width, 7000 / bitmap.height)
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(bitmap.width * scale))
    canvas.height = Math.max(1, Math.round(bitmap.height * scale))
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('이미지 편집을 지원하는 브라우저에서 열어 주세요.')
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
    for (const quality of [.91, .8, .65]) {
      const data = canvas.toDataURL('image/webp', quality)
      if (data.startsWith('data:image/webp;base64,') && data.length < 2700000) return data
    }
    throw new Error('이미지를 나누거나 크기를 줄여 다시 시도해 주세요.')
  } finally { bitmap.close() }
}

function formatDate(value?: string) {
  return value ? new Date(value).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul', month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '없음'
}

export function Editor({ db, initial, assets, review = false }: {
  db: SupabaseClient; initial: Snapshot; assets: Images; review?: boolean
}) {
  const publicUrl = review || process.env.NODE_ENV === 'development' ? '/teacher' : homepageUrl(process.env.NEXT_PUBLIC_VERCEL_ENV, process.env.NEXT_PUBLIC_HOMEPAGE_URL)
  const [snapshot, setSnapshot] = useState(initial)
  const [images, setImages] = useState(assets)
  const [active, setActive] = useState('')
  const [mobile, setMobile] = useState(false)
  const [dirty, setDirty] = useState(false)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [preview, setPreview] = useState(false)
  const [full, setFull] = useState(false)
  const [mode, setMode] = useState<'title' | 'body' | ''>('')
  const [panel, setPanel] = useState<'settings' | 'image' | 'sections' | 'options' | ''>('')
  const dialog = useRef<HTMLDialogElement>(null)
  const canvas = useRef<HTMLDivElement>(null)
  function show(value: typeof panel) {
    setPanel(value)
    dialog.current?.showModal()
  }
  function select(id = '', field: typeof mode = '', scroll = false) {
    setActive(id)
    setMode(field)
    setPreview(false)
    if (scroll) requestAnimationFrame(() => {
      const page = canvas.current?.querySelector('iframe')?.contentDocument
      const node = page?.getElementById('edit-' + id)
      node?.querySelector('details')?.setAttribute('open', '')
      node?.scrollIntoView({ block: 'center' })
    })
  }
  const uploaded = useRef(new Set(Object.keys(assets)))
  const { doc } = snapshot
  const current = doc.blocks.find(b => b.id === active)
  const index = doc.blocks.findIndex(b => b.id === active)

  useEffect(() => {
    if (!dirty) return
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = true }
    const check = (event: MouseEvent) => {
      const link = event.target instanceof Element && event.target.closest('a')
      if (link && !link.target && !window.confirm('저장하지 않은 변경사항이 있습니다. 이동할까요?')) {
        event.preventDefault()
        event.stopPropagation()
      }
    }
    window.addEventListener('beforeunload', warn)
    document.addEventListener('click', check, true)
    return () => { window.removeEventListener('beforeunload', warn); document.removeEventListener('click', check, true) }
  }, [dirty])

  function change(patch: Partial<typeof doc>) {
    setDirty(true)
    setMessage('')
    setSnapshot(prev => ({ ...prev, doc: { ...prev.doc, ...patch } }))
  }
  function update(patch: Partial<Block>) {
    change({ blocks: doc.blocks.map(b => b.id === active ? { ...b, ...patch } : b) })
  }
  function add(after = doc.blocks.length - 1) {
    if (doc.blocks.length >= 30) return setMessage('최대 30개까지 등록할 수 있습니다.')
    const next = block(crypto.randomUUID())
    const blocks = doc.blocks.slice()
    blocks.splice(after + 1, 0, next)
    change({ blocks })
    select(next.id, 'title', true)
  }
  async function upload(file?: File) {
    if (!file || busy || !current) return
    setBusy(true)
    try {
      const data = await compress(file)
      const id = crypto.randomUUID() + '.webp'
      setImages(prev => ({ ...prev, [id]: data }))
      update({ image: id, alt: '' })
      setMode('')
    } catch (e) { setMessage(e instanceof Error ? e.message : '이미지를 열 수 없습니다.') }
    finally { setBusy(false) }
  }
  async function save(publish: boolean) {
    const long = doc.blocks.find(b => b.text.length > 2500)
    if (long) { select(long.id, 'body', true); return setMessage('내용을 2,500자 이내로 줄여 주세요.') }
    if (publish) {
      if (!publicUrl) return
      const warning = publicUrl !== '/teacher' && sampleWarning(doc)
      if (warning) return setMessage(warning)
      if (!window.confirm(publicUrl + '에 표시한 항목을 공개합니다. 시간표와 연락처를 확인하셨나요?')) return
    }
    setBusy(true)
    setMessage('저장 중…')
    try {
      const revision = await persist(db, snapshot, images, publish, uploaded.current)
      const updated = new Date().toISOString()
      setSnapshot({ ...snapshot, revision, updated, live: publish ? updated : snapshot.live })
      setDirty(false)
      setMessage(publish ? '홈페이지에 반영했습니다.' : '초안을 저장했습니다. 공개 화면은 그대로입니다.')
    } catch (e) { setMessage(e instanceof Error ? e.message : '저장 실패. 다시 시도해 주세요.') }
    finally { setBusy(false) }
  }

  function removeSection(item: Block) {
    const name = item.title.trim() || item.alt.trim() || item.text.trim().slice(0, 30) || '새 섹션'
    const number = doc.blocks.indexOf(item) + 1
    if (!window.confirm(number + '번째 섹션 ‘' + name + '’을 초안에서 삭제할까요?\n홈페이지 반영 전까지 공개 화면은 그대로입니다.')) return
    change({ blocks: doc.blocks.filter(b => b.id !== item.id) })
    if (item.id === active) select()
    if (panel === 'options') dialog.current?.close()
  }
  function move(delta: number) {
    change({ blocks: reorder(doc.blocks, index, index + delta) })
    select(active, '', true)
  }
  const editing: Editing | undefined = preview ? undefined : {
    id: active,
    settings: () => show('settings'),
    title: current && mode === 'title' && <textarea key={active} autoFocus className="edit-title" aria-label="제목"
      placeholder="제목 입력" maxLength={100} rows={current.title.split('\n').length} value={current.title}
      onChange={e => update({ title: e.target.value })} />,
    body: current && mode === 'body' && <BodyField key={active} body={current} change={update} />,
    section: (b, content) => <div key={b.id} id={'edit-' + b.id}
      className={'edit-part' + (active === b.id ? ' chosen' : '')}
      onClickCapture={e => {
        const el = e.target as Element
        if (el.closest('.hp-body,.edit-title,.insert')) return
        if (el.closest('summary')) { select(b.id); return }
        if (el.closest('.next')) return
        e.preventDefault()
        e.stopPropagation()
        if (el.closest('figure,.hp-link')) {
          select(b.id)
          show(el.closest('figure') ? 'image' : 'options')
        } else if (el.closest('h1,h2')) select(b.id, 'title')
        else if (el.closest('p,h3,dl,ol')) select(b.id, 'body')
        else select(b.id)
      }}>
      {content}
      <div className="insert">
        <button title="다음에 섹션 추가" aria-label={(b.title || b.alt || '섹션') + ' 다음에 추가'}
          onClick={() => add(doc.blocks.indexOf(b))}>＋</button>
        <button title="위 섹션 삭제" aria-label={(b.title || b.alt || '섹션') + ' 섹션 삭제'}
          onClick={() => removeSection(b)}>−</button>
      </div>
    </div>,
  }
  const shown = doc.blocks.filter(b => b.visible && (b.title.trim() || b.text.trim() || b.image || (!preview && active === b.id)))
  const label = current?.title || current?.alt || '새 섹션'
  return (
    <div className={'hp-editor hp-inline-editor' + (full ? ' full' : '')} ref={canvas}
      onKeyDown={e => {
        if (e.key === 'Escape' && !dialog.current?.open && !(e.target as Element).closest('.hp-url')) {
          if (active) select()
          else setFull(false)
        }
      }}>
      <div className="hp-bar" inert={busy}>
        <div><h1>홈페이지 관리</h1>
          <small>{dirty ? '저장하지 않은 변경사항' : '초안 ' + formatDate(snapshot.updated)} · 최근 반영 {formatDate(snapshot.live)}</small>
        </div>
        <div className="hp-actions">
          <button aria-pressed={!mobile} onClick={() => setMobile(false)}>PC</button>
          <button aria-pressed={mobile} onClick={() => setMobile(true)}>모바일</button>
          <button onClick={() => setFull(!full)}>{full ? '전체화면 닫기' : '전체화면'}</button>
          <button onClick={() => { setActive(''); setMode(''); setPreview(!preview) }}>{preview ? '편집으로' : '미리보기'}</button>
          <button title="초안만 저장합니다" onClick={() => save(false)}>임시저장</button>
          {publicUrl && <button className="hp-primary" title="확인 후 변경사항을 바로 공개합니다" onClick={() => save(true)}>홈페이지 반영</button>}
        </div>
      </div>
      <div className="hp-actions hp-context" inert={busy}>
        {preview ? <small>공개할 초안을 확인하고 있습니다.</small> : current ? <>
          <button onClick={() => select()}>완료</button>
          <button aria-pressed={mode === 'title'} onClick={() => select(active,'title',true)}>제목</button>
          <button aria-pressed={mode === 'body'} onClick={() => select(active,'body',true)}>본문</button>
          <button onClick={() => show('image')}>이미지</button>
          {current.image && !/^Q[.．]/i.test(current.title) && <select aria-label="이미지 배치"
            value={current.layout || 'auto'} onChange={e => {
              setMode('')
              update({ layout: e.target.value as Layout })
            }}>
            {Object.entries(layouts).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </select>}
          <button disabled={index <= 0} aria-label="위로 이동" onClick={() => move(-1)}>↑</button>
          <button disabled={index === doc.blocks.length - 1} aria-label="아래로 이동" onClick={() => move(1)}>↓</button>
          <button onClick={() => show('options')}>더보기</button>
          <button onClick={() => add(index)}>＋ 다음에 추가</button>
          <button className="hp-minus" onClick={() => removeSection(current)}>− 섹션 삭제</button>
        </> : <>
          <button onClick={() => show('sections')}>섹션 목록</button>
          <button onClick={() => add()}>＋ 섹션 추가</button>
          <button onClick={() => show('settings')}>기본 설정 · 상담</button>
          <small>제목, 본문이나 이미지를 눌러 수정하세요.</small>
        </>}
        {publicUrl && !current && <a href={publicUrl} target="_blank" rel="noopener noreferrer">공개 화면 ↗</a>}
      </div>
      {message && <div className="hp-result" role="status">{message}</div>}
      <div className="hp-stage" inert={busy}>
        <Landing doc={{ ...doc, blocks: shown }} images={images} editing={editing} mobile={mobile} />
      </div>
      <dialog ref={dialog} onClose={() => setPanel('')} onCancel={e => { if (busy) e.preventDefault() }}>
        <fieldset disabled={busy} className="hp-tools">
          <div className="hp-row">
            <b>{panel === 'settings' ? '기본 설정 · 상담 연락처' : panel === 'sections' ? '섹션 목록' : label}</b>
            <button onClick={() => dialog.current?.close()}>닫기 ×</button>
          </div>
          {panel === 'sections' && doc.blocks.map((b,i) => <div className="hp-row" key={b.id}>
            <button onClick={() => {
              if (!b.visible) change({blocks:doc.blocks.map(item => item === b ? {...item,visible:true} : item)})
              dialog.current?.close()
              select(b.id, '', true)
            }}>{i + 1}　{b.title || b.alt || '새 섹션'}{!b.visible && ' · 다시 표시'}</button>
            <div className="hp-actions">
              <button aria-label={i + 1 + '번째 섹션 다음에 추가'} onClick={() => { dialog.current?.close(); add(i) }}>＋</button>
              <button className="hp-minus" aria-label={i + 1 + '번째 섹션 삭제'} onClick={() => removeSection(b)}>−</button>
            </div>
          </div>)}
          {panel === 'settings' && <>
            <label>홈페이지 이름<input maxLength={50} value={doc.brand} onChange={e => change({ brand: e.target.value })} /></label>
            <label>카카오톡 1:1 채팅 주소<input placeholder="https://pf.kakao.com/…/chat" maxLength={500} value={doc.channel} onChange={e => change({ channel: e.target.value })} /></label>
            <label>출강 학원과 연락처<textarea rows={4} maxLength={1500} value={doc.phones} onChange={e => change({ phones: e.target.value })} /></label>
          </>}
          {panel === 'options' && current && <>
            <small>제목을 Q.로 시작하면 접이식 질문으로 표시됩니다.</small>
            <label>자세히 보기 링크<input maxLength={500} value={current.link} onChange={e => update({ link: e.target.value })} placeholder="https://" /></label>
            <button onClick={() => { update({ visible: false }); dialog.current?.close(); select() }}>섹션 숨기기</button>
            <button className="hp-minus" onClick={() => removeSection(current)}>섹션 삭제</button>
          </>}
          {panel === 'image' && current && <>
            <label className="hp-drop" onDragOver={e => e.preventDefault()} onDrop={e => {
              e.preventDefault(); void upload(e.dataTransfer.files[0])
            }}>
              {images[current.image] && (
                // eslint-disable-next-line @next/next/no-img-element -- browser-local upload thumbnail
                <img alt="선택한 이미지" src={images[current.image]} />
              )}
              <span>{current.image ? '이미지 교체' : '이미지 선택 또는 끌어놓기'}</span>
              <small>JPG · PNG · WebP / 최대 15MB</small>
              <input type="file" accept="image/png,image/jpeg,image/webp" onChange={e => { void upload(e.target.files?.[0]); e.target.value = '' }} />
            </label>
            <small>글과 이미지를 함께 넣을 수 있습니다. 긴 시간표는 여러 장으로 나눠 등록하면 휴대폰에서 읽기 편합니다.</small>
            {current.image && <>
              <button onClick={() => update({ image: '', alt: '' })}>이미지만 제거</button>
              <label>이미지 설명<input maxLength={200} value={current.alt} onChange={e => update({ alt: e.target.value })} /></label>
            </>}
            {message && <small role="status">{message}</small>}
          </>}
        </fieldset>
      </dialog>
    </div>
  )
}
