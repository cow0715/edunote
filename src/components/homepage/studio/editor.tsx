'use client'

import { useEffect, useRef, useState } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { block, persist, reorder, homepageUrl, sampleWarning, type Block, type Images, type Snapshot } from './model'
import { BodyField } from './body-field'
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
  const [active, setActive] = useState(initial.doc.blocks[0]?.id || '')
  const [mobile, setMobile] = useState(false)
  const [dirty, setDirty] = useState(false)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [drag, setDrag] = useState('')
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
  function add() {
    if (doc.blocks.length >= 30) return setMessage('최대 30개까지 등록할 수 있습니다.')
    const next = block(crypto.randomUUID())
    change({ blocks: [...doc.blocks, next] })
    setActive(next.id)
  }
  async function upload(file?: File) {
    if (!file || busy || !current) return
    setBusy(true)
    try {
      const data = await compress(file)
      const id = crypto.randomUUID()
      setImages(prev => ({ ...prev, [id]: data }))
      update({ image: id, alt: '' })
    } catch (e) { setMessage(e instanceof Error ? e.message : '이미지를 열 수 없습니다.') }
    finally { setBusy(false) }
  }
  async function save(publish: boolean) {
    const long = doc.blocks.find(b => b.text.length > 2500)
    if (long) { setActive(long.id); return setMessage('내용을 2,500자 이내로 줄여 주세요.') }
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

  return (
    <div className="hp-editor">
      <div className="hp-bar">
        <div><h1>홈페이지 관리</h1>
          <small>{dirty ? '저장하지 않은 변경사항' : '초안 ' + formatDate(snapshot.updated)}　·　최근 반영 {formatDate(snapshot.live)}</small>
        </div>
        <div className="hp-actions">
          {publicUrl && <a href={publicUrl} target="_blank" rel="noopener noreferrer">공개 화면 ↗</a>}
          <button disabled={busy} onClick={() => save(false)}>임시저장</button>
          {publicUrl && <button disabled={busy} className="hp-primary" onClick={() => save(true)}>홈페이지 반영</button>}
        </div>
      </div>
      <p role="status">{message || (publicUrl ? '임시저장한 내용은 공개되지 않습니다. 제목을 Q.로 시작하면 접이식 질문과 답변으로 표시됩니다.' : '홈페이지 연결 전입니다. 예시 사진과 글을 교체하고 임시저장하세요. 초안은 공개되지 않습니다.')}</p>
      <div className="hp-work">
        <fieldset disabled={busy} className="hp-tools">
          <div className="hp-row"><b>페이지 구성</b><button onClick={add}>＋ 항목 추가</button></div>
          <div className="hp-order">
            {doc.blocks.map((b, i) => (
              <button key={b.id} draggable onDragStart={() => setDrag(b.id)} onDragEnd={() => setDrag('')}
                onDragOver={e => e.preventDefault()} onDrop={e => {
                  e.preventDefault()
                  if (drag) change({ blocks: reorder(doc.blocks, doc.blocks.findIndex(item => item.id === drag), i) })
                }}
                aria-pressed={active === b.id} onClick={() => setActive(b.id)}>
                <span>{i + 1}　{b.title.replaceAll('\n', ' ') || b.alt || '새 항목'}</span>
                <small>{b.visible ? b.image ? '이미지' : '글' : '숨김'}</small>
              </button>
            ))}
          </div>
          {current && <>
            <div className="hp-row">
              <label className="hp-check"><input type="checkbox" checked={current.visible} onChange={e => update({ visible: e.target.checked })} /> 공개</label>
              <div className="hp-actions">
                <button disabled={index <= 0} aria-label="위로 이동" onClick={() => change({ blocks: reorder(doc.blocks, index, index - 1) })}>↑</button>
                <button disabled={index === doc.blocks.length - 1} aria-label="아래로 이동" onClick={() => change({ blocks: reorder(doc.blocks, index, index + 1) })}>↓</button>
                <button onClick={() => {
                  if (!window.confirm('이 항목을 초안에서 삭제할까요?')) return
                  const blocks = doc.blocks.filter(b => b.id !== active)
                  change({ blocks }); setActive(blocks[0]?.id || '')
                }}>삭제</button>
              </div>
            </div>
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
            <label>제목<textarea rows={2} maxLength={100} value={current.title} onChange={e => update({ title: e.target.value })} /></label>
            <div inert={busy}><BodyField key={active} body={current} change={update} /></div>
            <label>자세히 보기 링크<input maxLength={500} value={current.link} placeholder="https://" onChange={e => update({ link: e.target.value })} /></label>
          </>}
          <details><summary>기본 설정 · 상담 연락처</summary>
            <label>홈페이지 이름<input maxLength={50} value={doc.brand} onChange={e => change({ brand: e.target.value })} /></label>
            <label>카카오톡 1:1 채팅 주소<input placeholder="https://pf.kakao.com/…/chat" maxLength={500} value={doc.channel} onChange={e => change({ channel: e.target.value })} /></label>
            <label>출강 학원과 연락처<textarea rows={4} maxLength={1500} value={doc.phones} onChange={e => change({ phones: e.target.value })} /></label>
          </details>
        </fieldset>
        <div className="hp-view">
          <div className="hp-row"><b>미리보기</b><div className="hp-actions">
            <button aria-pressed={!mobile} onClick={() => setMobile(false)}>PC</button>
            <button aria-pressed={mobile} onClick={() => setMobile(true)}>모바일</button>
          </div></div>
          <div className={mobile ? 'hp-frame hp-mobile' : 'hp-frame'}>
            <Landing doc={doc} images={images} review={review || !publicUrl} />
          </div>
        </div>
      </div>
    </div>
  )
}
