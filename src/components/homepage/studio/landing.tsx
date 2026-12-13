'use client'

import { useRef, useState } from 'react'
import { policies } from '../public-info'
import { safeLink, type Document, type Images } from './model'
import './studio.css'

export function Landing({ doc, images, review = false }: { doc: Document; images: Images; review?: boolean }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [panel, setPanel] = useState('')
  const shown = doc.blocks.filter(b => b.visible && (b.text || b.title || b.image))
  const channel = safeLink(doc.channel, true)
  const policy = panel === 'terms' || panel === 'privacy' ? policies[panel] : null
  const picture = shown.find(b => b.id === panel)
  function open(value: string) {
    setPanel(value)
    dialog.current?.showModal()
  }
  const chat = channel
    ? <a className="hp-talk" target="_blank" rel="noopener noreferrer" href={channel}>카카오톡 상담 ↗</a>
    : <button className="hp-talk" onClick={() => open('chat')}>카카오톡 상담</button>

  return (
    <div className="hp-site">
      <div className="hp-mast"><strong>{doc.brand}</strong>{chat}</div>
      {shown.map((b, index) => {
        const url = safeLink(b.link)
        const image = images[b.image]
        if (!image && /^Q[.．]\s*/i.test(b.title)) return (
          <details key={b.id}>
            <summary>{b.title}</summary>
            {b.text && <p>{b.text}</p>}
            {url && <a className="hp-link" href={url} target="_blank" rel="noopener noreferrer">자세히 보기 ↗</a>}
          </details>
        )
        const hasText = Boolean(b.title || b.text)
        const title = index === 0 ? <h1>{b.title}</h1> : <h2>{b.title}</h2>
        return (
          <section key={b.id} className={!index && image && hasText ? 'hp-hero' : image ? 'hp-photo' : 'hp-lines'}>
            {hasText && <div>{b.title && title}
              {b.text && <p>{b.text}</p>}
              {url && <a className="hp-link" href={url} target="_blank" rel="noopener noreferrer">자세히 보기 ↗</a>}
            </div>}
            {image && <button className="hp-picture" onClick={() => open(b.id)} aria-label={(b.alt || b.title) + ' 확대'}>
              {/* eslint-disable-next-line @next/next/no-img-element -- local WebP previews and private data URLs */}
              <img src={image} alt={b.alt || b.title} loading={index ? 'lazy' : 'eager'} />
            </button>}
            {url && !hasText && <a className="hp-link" href={url} target="_blank" rel="noopener noreferrer">자세히 보기 ↗</a>}
          </section>
        )
      })}
      {!shown.length && <p className="hp-empty">공개할 이미지나 글을 추가해 주세요.</p>}
      <footer>
        <strong>{doc.brand}</strong>
        <p>{doc.phones}</p>
        <div><button onClick={() => open('terms')}>이용약관</button>
          <button onClick={() => open('privacy')}>개인정보 처리방침</button>
          {!review && process.env.NODE_ENV === 'development' && <a href="/course">내 수업 ↗</a>}
        </div>
        {review && <small>강사 검토용 · 기본 교재 이미지와 일정, 연락처는 예시입니다.</small>}
      </footer>
      <dialog ref={dialog} aria-label={policy?.title || picture?.alt || picture?.title || '수강상담'}>
        <button className="hp-close" onClick={() => dialog.current?.close()}>닫기 ×</button>
        {policy && <article><h2>{policy.title}</h2><p>{policy.summary}</p>
          {policy.sections.map(([name, body]) => <div key={name}><h3>{name}</h3><p>{body}</p></div>)}
        </article>}
        {panel === 'chat' && <article><h2>수강상담</h2><p>카카오톡 주소가 아직 등록되지 않았습니다.</p><p>{doc.phones}</p></article>}
        {picture && images[picture.image] && (
          // eslint-disable-next-line @next/next/no-img-element -- display original uploaded WebP
          <img src={images[picture.image]} alt={picture.alt || picture.title} />
        )}
      </dialog>
    </div>
  )
}
