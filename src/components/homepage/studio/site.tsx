import { Rich } from './rich'
import type { Body } from './format'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { gallery, question, decoration, youtubeId, safeLink, type Document, type Images, type Block } from './model'

export type Editing = {
  id: string
  title?: ReactNode
  body?: ReactNode
  section: (block: Block, content: ReactNode) => ReactNode
  settings: () => void
}

function Mark() {
  return <svg aria-hidden="true" width="32" height="32" viewBox="0 0 32 32" fill="currentColor">
          <path d="M1 6 14 10V29L1 24ZM17 10 30 6V24L17 29Z"/><path d="M17 3 28 1 17 7Z"/>
        </svg>
}

function Phones({ text, body }: { text: string; body?: Body }) {
  let next = 0
  return text.split('\n').filter(Boolean).map((line, index) => {
    const start = text.indexOf(line, next)
    next = start + line.length
    const content = body ? <Rich body={body} start={start} value={line} /> : line
    const number = line.match(/0\d{1,2}[- ]?\d{3,4}[- ]?\d{4}/)?.[0]
    return <p key={index}>{number && !body?.formats?.some(r => r.href && r.from < next && r.to > start) ? <a href={'tel:' + number.replace(/\D/g, '')}>{content} ↗</a> : content}</p>
  })
}

function ChatLink({ url, floating = false }: { url: string; floating?: boolean }) {
  return <a className={floating ? 'inquiry floating' : 'inquiry'} href={url} target="_blank" rel="noopener noreferrer">
    <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="currentColor"><path d="M12 2.5C6.2 2.5 1.5 6.2 1.5 11c0 3 2 5.7 5.2 7.2L5.3 22l5.4-2.7h1.3c5.8 0 10.5-3.7 10.5-8.3S17.8 2.5 12 2.5Z"/></svg>
    카카오톡 상담
  </a>
}

function Album({ block, images, failed, open }: {
  block: Block; images: Images; failed: boolean; open: (id: string) => void
}) {
  const [position,setPosition] = useState(0)
  const photos = block.photos ?? []
  const slides = block.kind === 'slides'
  const index = Math.min(position,photos.length - 1)
  if (!photos.length) return <figure className="hp-empty">사진 추가</figure>
  return <div className={'hp-album ' + block.kind}>
    {photos.map((p,i) => slides && i !== index ? null : <figure key={p.image}>
      {images[p.image] ? <button className="hp-picture" onClick={() => open(p.image)} aria-label={p.alt + ' 확대'}>
        {/* eslint-disable-next-line @next/next/no-img-element -- shared static renderer */}
        <img src={images[p.image]} alt={p.alt} loading="lazy" />
      </button> : <div className="placeholder">{failed ? '이미지를 불러오지 못했습니다.' : ''}</div>}
    </figure>)}
    {slides && photos.length > 1 && <div className="hp-pager">
      <button aria-label="이전 사진" onClick={() => setPosition((index + photos.length - 1) % photos.length)}>←</button>
      <span aria-live="polite">{index+1} / {photos.length}</span>
      <button aria-label="다음 사진" onClick={() => setPosition((index+1) % photos.length)}>→</button>
    </div>}
  </div>
}

export function Site({ doc, images, failed, editing }: { editing?: Editing; doc: Document; images: Images; failed:boolean }) {
  const root = useRef<HTMLElement>(null)
  const [panel, setPanel] = useState('')
  const channel = safeLink(doc.channel, true)
  const [showChat, setShowChat] = useState(false)
  useEffect(() => {
    const document = root.current!.ownerDocument
    const contact = document.getElementById('contact')
    if (!channel || !contact) return
    const observer = new IntersectionObserver(([entry]) => {
      setShowChat(!entry.isIntersecting && entry.boundingClientRect.top > 0)
    }, { rootMargin: '0px 0px 60px 0px' })
    observer.observe(contact)
    return () => observer.disconnect()
  }, [channel])
  const image = doc.blocks.flatMap(b => [b, ...(b.photos || []).map(p => ({ ...p, title:b.title, id:p.image }))]).find(b => 'image-' + b.id === panel)
  function open(id: string) {
    setPanel(id)
    root.current?.querySelector('dialog')?.showModal()
  }
  const faq = doc.blocks.find(question)
  const nav = doc.blocks.flatMap((b,i) => {
    if (decoration(b)) return []
    if (b.menu !== undefined && !question(b)) return b.menu.trim() ? [{id:'part-'+b.id,name:b.menu.trim()}] : []
    if (!i && !question(b)) return []
    if (question(b)) return b === faq ? [{ id:'faq', name:'자주 묻는 질문' }] : []
    const label = (b.title || b.alt).trim().split('\n')[0]
    if (!label) return []
    if (label === '연간 학습 계획 예시') return []
    const names: Record<string,string> = { '선생님 소개':'선생님 소개', '학습 변화 예시':'학습 사례', '수업의 흐름':'수업 안내', '커리큘럼과 교재':'커리큘럼', '지역별 출강 안내':'출강 안내' }
    return [{ id:'part-' + b.id, name:names[label] || label.slice(0,14) }]
  })
  const [current, setCurrent] = useState('')
  useEffect(() => {
    const document = root.current!.ownerDocument
    const window = document.defaultView!
    function track() {
      const top = document.querySelector('header')?.getBoundingClientRect().bottom ?? 0
      const active = Array.from(document.querySelectorAll<HTMLElement>('[data-anchor]')).filter(el => el.getBoundingClientRect().top <= top + 64).pop()
      const bottom = window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 3
      const selected = document.getElementById(window.location.hash.slice(1))
      if (bottom && selected && selected.getBoundingClientRect().top >= top - 2) {
        setCurrent(window.location.hash)
      } else setCurrent(active ? '#' + active.id : '')
    }
    const target = document.getElementById(window.location.hash.slice(1))
    if (target) target.scrollIntoView()
    track()
    window.addEventListener('scroll',track,{passive:true})
    window.addEventListener('hashchange', track)
    return () => {
      window.removeEventListener('scroll',track)
      window.removeEventListener('hashchange',track)
    }
  }, [])
  return <main ref={root} onClickCapture={editing ? e => {
    const el = e.target as Element
    if (el.closest('.wordmark,.chat-status,.inquiry,.contact,footer') && !el.closest('.legal,.top-link')) {
      e.preventDefault()
      e.stopPropagation()
      editing.settings()
    }
  } : undefined} className={channel ? 'hp-site hp-public chat-on' : 'hp-site hp-public'} id="home-top">
    <header><div className="wrap mast">
      <a className="wordmark" href="#home-top">
        <Mark />{doc.brand}
      </a>
      <nav aria-label="주요 메뉴">{nav.map(n => <a key={n.id} href={'#'+n.id} aria-current={current==='#'+n.id?'location':undefined}><span>{n.name}</span><span className="short-name">{({'선생님 소개':'소개','수업 안내':'수업','커리큘럼':'커리큘럼','출강 안내':'출강','학습 사례':'사례','자주 묻는 질문':'FAQ'} as Record<string,string>)[n.name] || n.name}</span></a>)}</nav>
      {channel ? <ChatLink url={channel} /> : <span className="chat-status">상담 준비 중</span>}
    </div></header>
    {doc.blocks.map((b,i) => {
      const selected = editing?.id === b.id ? editing : undefined
      const title = selected?.title || b.title
      const field = selected?.body
      const url = safeLink(b.link)
      const src = images[b.image]
      const [intro,...notes] = b.text.split(/\n+(?=※)/)
      const bodyText = b.image ? intro : b.text
      // Resolve consecutive fragments in reading order, including repeated labels.
      let offset = 0
      function styled(value: string) {
        const start = bodyText.indexOf(value, offset)
        if (start < 0) return value
        offset = start + value.length
        return <Rich body={b} start={start} value={value} />
      }
      const photo = b.image && <figure>
        {src ? <button className="hp-picture" onClick={() => open('image-' + b.id)} aria-label={(b.alt || b.title) + ' 확대'}>
          {/* eslint-disable-next-line @next/next/no-img-element -- static Pages build */}
          <img src={src} alt={b.alt || b.title} loading={i ? 'lazy' : 'eager'} />
        </button> : <div className="placeholder">{failed ? '이미지를 불러오지 못했습니다.' : ''}</div>}
        {notes.length>0 && <figcaption><Rich body={b} start={b.text.indexOf(notes[0], intro.length)} value={b.text.slice(b.text.indexOf(notes[0], intro.length))} /></figcaption>}
      </figure>
      const lines = bodyText.trim().split('\n').map(s => s.match(/^(\d\d)\s+(\S+)\s+(.+)$/))
      const steps = lines.length === 3 && lines.every(Boolean)
      const academy = /출강|학원|시간표/.test(b.title)
      const map = url && /^(?:map\.naver\.com|naver\.me|map\.kakao\.com|kko\.to|place\.map\.kakao\.com)$/.test(new URL(url).hostname)
      const more = url && <a className="hp-link" href={url} target="_blank" rel="noreferrer">{map ? '위치 보기' : '자세히 보기'} ↗</a>
      function render() {
        if (question(b) && !selected?.title) return <div key={b.id} className="wrap questions">
          {b === faq && <h2 id="faq" data-anchor="">자주 묻는 질문</h2>}
          <details><summary><b>Q.</b>{b.title.replace(/^Q[.．]\s*/i,'') || '질문 입력'}</summary>{field || <p><Rich body={b} value={bodyText} /></p>}{photo}{more}</details>
        </div>
        if (b.kind && b.kind !== 'faq') {
          const video = b.kind === 'video' && youtubeId(b.link)
          const heading = title && (i ? <h2>{title}</h2> : <h1>{title}</h1>)
          const media = photo || (editing && ['image','mixed'].includes(b.kind) && <figure className="hp-empty">이미지 추가</figure>)
          return <section key={b.id} id={'part-'+b.id} data-anchor="" className={'hp-custom wrap hp-' + b.kind}>
            {decoration(b) ? (b.kind === 'line' && <hr />)
              : b.kind === 'button' ? <a className="hp-cta hp-link" href={url || undefined} target="_blank" rel="noreferrer">{b.title || '버튼 설정'} ↗</a>
              : gallery(b) ? <>{heading}<Album block={b} images={images} failed={failed} open={id => open('image-' + id)} /></>
              : b.kind === 'video' ? <>{heading}{video && !editing
                ? <iframe referrerPolicy="strict-origin-when-cross-origin" loading="lazy" title={b.title || '유튜브 영상'} src={'https://www.youtube-nocookie.com/embed/' + video} allowFullScreen />
                : <button className="hp-empty hp-link">▶ {video ? '영상 설정 · 미리보기에서 재생' : '유튜브 주소 입력'}</button>}</>
              : <div className={'hp-compose ' + (media && (heading || bodyText || field || more) ? b.layout || 'top' : '')}>
                {media}
                {(heading || field || bodyText || more || (!media && editing)) && <div>
                  {heading}{field || (bodyText && <p><Rich body={b} value={bodyText} /></p>)}{more}
                  {!heading && !bodyText && !field && editing && <p>본문 입력</p>}
                </div>}
              </div>}
          </section>
        }
        if (b.image && b.layout && ['left','right','top','bottom'].includes(b.layout)) {
          const first = b.layout === 'left' || b.layout === 'top'
          const copy = (title || bodyText || field || more) && <div className="layout-copy">
            {!i && <div className="signature">CHU JIHYE ENGLISH</div>}
            {title && (i ? <h2>{title}</h2> : <h1>{title}</h1>)}
            {field || (bodyText && (academy ? <Phones text={bodyText} body={b} /> : <p><Rich body={b} value={bodyText} /></p>))}
            {more}
          </div>
          const side = copy && (b.layout === 'left' || b.layout === 'right')
          return <section key={b.id} id={'part-'+b.id} data-anchor="" className={i ? 'wrap part' : 'lead'}>
            <div className={'layout-row' + (!i ? ' wrap lead-in' : '') + (side ? ' side' : '')}>
              {first && photo}{copy}{!first && photo}
            </div>
          </section>
        }
        if (!selected?.title && (field || bodyText) && b.title === '선생님 소개') {
          const [statement, ...body] = bodyText.split('\n\n')
          return <section key={b.id} className="wrap part teacher-note" data-anchor="" id={'part-'+b.id}>
            <div><h2>{b.title}</h2><span>수능 영어 · 추지혜</span></div>
            {field || <div><h3>{styled(statement)}</h3>{body.map((p,n) => <p key={n}>{styled(p)}</p>)}{more}</div>}{photo}
          </section>
        }
        if (!selected?.title && !field && ['연간 학습 계획 예시','학습 변화 예시'].includes(b.title)) {
          const plan = b.title.startsWith('연간')
          const rows = bodyText.split('\n').map(line => line.split('　'))
          if (rows.every(row => row.length === 3)) return <section key={b.id} id={'part-'+b.id} data-anchor="" className="wrap part guide">
            <div><h2>{b.title}</h2><p>{plan ? '학기별로 공부할 내용을 정리한 예시입니다. 실제 진도는 개강 안내에서 확인해 주세요.' : '실제 수강후기가 아닌 학습 방법 예시입니다.'}</p></div>
            <dl>{rows.map(([label, name, body],n) => <div key={n}><dt><span>{styled(label)}</span>{styled(name)}</dt><dd>{styled(body)}</dd></div>)}</dl>{photo}{more}
          </section>
        }
        if (!i && (title || b.text || field)) return <section key={b.id} id={'part-'+b.id} data-anchor="" className="lead">
          <div className={'wrap lead-in' + (b.image?' split':'')}>
            <div><div className="signature">CHU JIHYE ENGLISH</div>
              <h1>{title || doc.brand}</h1>
              {field || <p><Rich body={b} value={bodyText} /></p>}
              {more || (nav[0] && <a href={'#'+nav[0].id} className="next">{nav[0].name} 보기 <span aria-hidden="true">↓</span></a>)}
            </div>
            {photo}
          </div>
        </section>
        return <section key={b.id} data-anchor="" id={'part-'+b.id} className={'wrap part ' + (steps?'steps':b.image?'books':'info')}>
          {title && <h2>{title}</h2>}
          {field || (steps ? <ol>{lines.map(row => row && <li key={row[1]}><span>{styled(row[1])}</span><strong>{styled(row[2])}</strong><p>{styled(row[3])}</p></li>)}</ol>
          : (b.text || more) && <div>{b.text && (academy ? <Phones text={bodyText} body={b} /> : <p><Rich body={b} value={bodyText} /></p>)}{more}</div>)}
          {steps && more}{photo}
        </section>
      }
      const styledBlock = b.kind || b.width || b.align || b.tone || b.spacing
      const content = styledBlock ? <div key={b.id} className={['hp-frame', b.width, b.align, b.tone, b.spacing].filter(Boolean).join(' ')}>{render()}</div> : render()
      return editing ? editing.section(b, content) : content
    })}
    <section id="contact" className="contact">
      <div className="wrap">
        <div><h2>{channel ? '수강 상담' : '상담 준비 중'}</h2>
          <p>{channel ? '현재 학년과 희망 지역, 궁금한 점을 카카오톡으로 보내 주세요.' : '카카오톡 채널이 열리면 이곳에서 1:1로 문의하실 수 있습니다.'}</p>
          <Phones text={doc.phones} />
        </div>
        {channel && <ChatLink url={channel} />}
      </div>
    </section>
    {channel && showChat && <ChatLink url={channel} floating />}
    <footer><div className="wrap">
      <div className="foot-line">
        <a className="wordmark" href="#home-top"><Mark />{doc.brand}</a>
        <div className="legal"><button onClick={() => open('terms')}>이용약관</button><button onClick={() => open('privacy')}>개인정보 처리방침</button></div>
        <a className="top-link" href="#home-top" aria-label="맨 위로">↑</a>
      </div>
      <div className="owner"><span>영어 강사 추지혜</span><small>© {new Date().getFullYear()} CHU JIHYE ENGLISH</small></div>
    </div></footer>
    <dialog aria-label={image?.alt || image?.title || (panel === 'terms' ? '이용약관' : '개인정보 처리방침')}>
      <button className="hp-close" onClick={() => root.current?.querySelector('dialog')?.close()}>닫기 ×</button>
      {image ? (
        // eslint-disable-next-line @next/next/no-img-element -- full-size public image
        <img src={images[image.image]} alt={image.alt || image.title} />
      ) : <article>
        {panel === 'terms' ? <><h2>이용약관</h2><p>추지혜 영어의 강의 안내 사이트입니다. 수강 등록과 결제는 각 학원에서 진행합니다. 일정과 잔여 좌석은 등록 전 학원에 확인해 주세요.</p><p>사진과 교재의 권리는 각 권리자에게 있습니다. 법으로 허용되는 경우 외에는 무단 복제와 배포를 삼가 주세요.</p></>
        : <><h2>개인정보 처리방침</h2><p>이 사이트는 회원가입, 결제 또는 상담내용 입력 기능을 두지 않습니다. 페이지와 이미지 전송을 위해 Cloudflare와 Supabase에 IP 주소 등 접속 정보가 전달됩니다.</p><p>유튜브 영상을 불러올 때 Google에 접속 정보가 전송될 수 있습니다. 카카오톡이나 학원으로 이동해 상담하면 해당 서비스에서 제공한 정보가 처리됩니다. </p></>}
        <Phones text={doc.phones} />
      </article>}
    </dialog>
  </main>
}
