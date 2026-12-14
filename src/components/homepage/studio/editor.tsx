'use client'

import { useEffect, useEffectEvent, useRef, useState } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { Undo2, Redo2, History, ImageIcon, Type, PanelsTopLeft, Columns2, Columns3, GalleryHorizontal, PlayCircle, Link2, MessageCircleQuestion, Minus, MoveVertical, GripVertical } from 'lucide-react'
import { Library, Versions } from './recovery'
import { record, restored, travel, type Timeline } from './changes'
import { loadImages, kinds, type Kind, gallery, decoration, question, populated, layouts, type Layout, block, persist, reorder, homepageUrl, sampleWarning, type Block, type Images, type Snapshot } from './model'
import { BodyField } from './body-field'
import type { Editing } from './site'
import { Landing } from './landing'

const icons = { image: ImageIcon, text: Type, mixed: PanelsTopLeft, grid2: Columns2, grid3: Columns3, slides: GalleryHorizontal, video: PlayCircle, button: Link2, faq: MessageCircleQuestion, line: Minus, space: MoveVertical }

function nameOf(b: Block) {
  return b.title.trim() || b.alt.trim() || b.text.trim().slice(0,30) || (b.kind ? kinds[b.kind] : '새 블록')
}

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
  const [saved, setSaved] = useState(initial.doc)
  const dirty = saved !== snapshot.doc
  const [timeline,setTimeline] = useState<Timeline>({past:[], future:[]})
  const typing = useRef({field:'', at:0})
  const saving = useRef(false)
  const [automatic,setAutomatic] = useState(false)
  const [failure,setFailure] = useState('')
  const [lastAuto,setLastAuto] = useState(false)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [preview, setPreview] = useState(false)
  const [full, setFull] = useState(false)
  const [mode, setMode] = useState<'title' | 'body' | ''>('')
  const [after, setAfter] = useState(0)
  const [drag, setDrag] = useState('')
  const [panel, setPanel] = useState<'versions' | 'library' | 'add' | 'settings' | 'image' | 'sections' | 'options' | ''>('')
  const dialog = useRef<HTMLDialogElement>(null)
  const canvas = useRef<HTMLDivElement>(null)
  function show(value: typeof panel) {
    setMessage('')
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

  function remember(field = '') {
    const now = Date.now()
    const merge = !!field && field === typing.current.field && now - typing.current.at < 800
    typing.current = {field, at:now}
    setTimeline(t => record(t,doc,merge))
  }
  function undo(redo: boolean) {
    const next = travel(timeline,doc,redo)
    if (!next || busy) return
    typing.current.field = ''
    setTimeline(next.timeline)
    setSnapshot(prev => ({...prev,doc:next.doc}))
    setMessage('')
    select()
  }
  async function restore(version: typeof doc) {
    if (!window.confirm('현재 초안의 공개 항목을 교체하고 자동 저장합니다. 숨긴 블록은 유지됩니다. 불러올까요?')) return
    setBusy(true)
    try {
      const loaded = await loadImages(db,version)
      for (const id of Object.keys(loaded)) uploaded.current.add(id)
      setImages(prev => ({...prev,...loaded}))
      change(restored(doc,version))
      dialog.current?.close()
      select()
      setMessage('초안에 불러왔습니다. 미리보기에서 확인한 뒤 반영해 주세요.')
    } catch { setMessage('이미지를 읽지 못해 기존 초안을 유지했습니다.') }
    finally { setBusy(false) }
  }
  function change(patch: Partial<typeof doc>, field = '') {
    remember(field || (!patch.blocks ? Object.keys(patch)[0] : ''))
    setMessage('')
    setSnapshot(prev => ({ ...prev, doc: { ...prev.doc, ...patch } }))
  }
  function update(patch: Partial<Block>) {
    const key = Object.keys(patch)[0]
    const field = ['title','text','alt','menu','link'].includes(key) ? active + key : ''
    change({ blocks: doc.blocks.map(b => b.id === active ? { ...b, ...patch } : b) }, field)
  }
  function add(position = doc.blocks.length - 1) {
    setAfter(position)
    show('add')
  }
  function insert(kind: Kind, copy?: Block) {
    if (doc.blocks.length >= 60) return setMessage('최대 60개까지 등록할 수 있습니다.')
    const next: Block = { ...(copy || block('')), id:crypto.randomUUID(), visible:true,
      ...(!copy ? {kind, menu:'', layout:kind === 'mixed' ? 'left' : 'top'} as const : { menu:'' }),
    }
    const position = copy ? doc.blocks.indexOf(copy) : after
    const blocks = doc.blocks.slice()
    blocks.splice(position + 1, 0, next)
    change({ blocks })
    const photo = gallery(next) || kind === 'image'
    const options = decoration(next) || ['button','video','faq'].includes(kind)
    select(next.id, copy || photo || options ? '' : 'body', true)
    if (copy || (!photo && !options)) dialog.current?.close()
    else setPanel(photo ? 'image' : 'options')
  }
  function choose(id: string, src: string) {
    if (!current) return
    const photos = current.photos || []
    if (photos.some(p => p.image === id)) return setMessage('이미 추가한 사진입니다.')
    if (gallery(current) && photos.length >= 12) return setMessage('최대 12장까지 등록할 수 있습니다.')
    uploaded.current.add(id)
    setImages(prev => ({...prev,[id]:src}))
    const photo = {image:id,alt:''}
    update(gallery(current) ? {photos:[...photos,photo]} : current.image === id ? {} : photo)
    setPanel('image')
  }
  async function upload(files: FileList | null, target = current) {
    if (!files?.length || busy || !target) return
    const many = gallery(target)
    if (!many && files.length > 1) return setMessage('여러 장은 2열, 3열 또는 슬라이드 블록에 넣어 주세요.')
    const list = Array.from(files)
    if (many && (target.photos?.length || 0) + list.length > 12) return setMessage('한 블록에 사진은 12장까지 넣을 수 있습니다.')
    setBusy(true)
    try {
      const additions: Images = {}
      const photos = [...target.photos || []]
      for (const file of list) {
        const image = crypto.randomUUID() + '.webp'
        additions[image] = await compress(file)
        photos.push({image,alt:''})
        if (!many) break
      }
      setImages(prev => ({ ...prev, ...additions }))
      const patch = many ? {photos} : photos[photos.length-1]
      change({blocks:doc.blocks.map(b => b.id === target.id ? {...b,...patch} : b)})
      setMode('')
    } catch (e) { setMessage(e instanceof Error ? e.message : '이미지를 열 수 없습니다.') }
    finally { setBusy(false) }
  }
  const autosave = useEffectEvent(() => { void save(false,true) })
  useEffect(() => {
    if (!dirty || busy || automatic || failure) return
    const timer = window.setTimeout(() => autosave(), 2200)
    return () => window.clearTimeout(timer)
  },[dirty,busy,automatic,failure,doc])

  async function save(publish: boolean, auto = false) {
    if (busy || saving.current || (auto && !dirty)) return
    const long = doc.blocks.find(b => b.text.length > 2500)
    if (long) { select(long.id, 'body', true); return setMessage('내용을 2,500자 이내로 줄여 주세요.') }
    if (publish) {
      if (!publicUrl) return
      const warning = publicUrl !== '/teacher' && sampleWarning(doc)
      if (warning) return setMessage(warning)
      if (!window.confirm(publicUrl + '에 표시한 항목을 공개합니다. 시간표와 연락처를 확인하셨나요?')) return
    }
    saving.current = true
    setFailure('')
    if (auto) setAutomatic(true)
    else { setBusy(true); setMessage('저장 중…') }
    try {
      const revision = await persist(db, snapshot, images, publish, uploaded.current)
      const updated = new Date().toISOString()
      setSnapshot(prev => ({ ...prev, revision, updated, live: publish ? updated : prev.live }))
      setSaved(doc)
      setLastAuto(auto)
      if (!auto) setMessage(publish ? '홈페이지에 반영했습니다.' : '초안을 저장했습니다. 공개 화면은 그대로입니다.')
    } catch (e) {
      if (!auto) setMessage('')
      setFailure(e instanceof Error ? e.message : '저장 실패. 다시 시도해 주세요.')
    } finally {
      saving.current = false
      if (auto) setAutomatic(false)
      else setBusy(false)
    }
  }

  function removeSection(item: Block) {
    const name = nameOf(item)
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
      onDragOver={e => {
        if (!e.dataTransfer.types.includes('Files')) return
        e.preventDefault()
        e.dataTransfer.dropEffect = 'copy'
      }}
      onDrop={e => {
        if (!e.dataTransfer.files.length) return
        e.preventDefault()
        if (decoration(b) || ['button','video','faq'].includes(b.kind || '')) return setMessage('이미지를 넣을 수 있는 블록에 놓아 주세요.')
        select(b.id)
        show('image')
        void upload(e.dataTransfer.files,b)
      }}
      className={'edit-part' + (active === b.id ? ' chosen' : '')}
      onClickCapture={e => {
        const el = e.target as Element
        if (el.closest('.hp-body,.edit-title,.insert,.hp-pager')) return
        if (el.closest('summary')) { select(b.id); return }
        if (b.kind === 'faq') { select(b.id); show('options'); return }
        if (decoration(b)) { select(b.id); show('options'); return }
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
  const shown = doc.blocks.filter(b => b.visible && (populated(b) || !preview))
  const label = current ? nameOf(current) : '새 블록'
  const simple = current && (decoration(current) || current.kind === 'button' || current.kind === 'video' || current.kind === 'faq')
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
          <small className="hp-saved" role="status">{automatic ? '초안 자동 저장 중…' : failure ? '저장 실패' : dirty ? '자동 저장 대기 중' : (lastAuto ? '자동 저장됨 ' : '초안 ') + formatDate(snapshot.updated)} · 최근 반영 {formatDate(snapshot.live)}</small>
        </div>
        <div className="hp-actions">
          <button title="실행 취소" aria-label="실행 취소" disabled={!timeline.past.length} onClick={() => undo(false)}><Undo2 size={18} /></button>
          <button title="다시 실행" aria-label="다시 실행" disabled={!timeline.future.length} onClick={() => undo(true)}><Redo2 size={18} /></button>
          <button className="hp-history" onClick={() => show('versions')}><History size={17}/>공개 기록</button>
          <button aria-pressed={!mobile} onClick={() => setMobile(false)}>PC</button>
          <button aria-pressed={mobile} onClick={() => setMobile(true)}>모바일</button>
          <button onClick={() => setFull(!full)}>{full ? '전체화면 닫기' : '전체화면'}</button>
          <button onClick={() => { setActive(''); setMode(''); setPreview(!preview) }}>{preview ? '편집으로' : '미리보기'}</button>
          <button disabled={automatic} title="초안만 저장합니다" onClick={() => save(false)}>임시저장</button>
          {publicUrl && <button disabled={automatic} className="hp-primary" title="확인 후 변경사항을 바로 공개합니다" onClick={() => save(true)}>홈페이지 반영</button>}
        </div>
      </div>
      <div className="hp-actions hp-context" inert={busy}>
        {preview ? <small>공개할 초안을 확인하고 있습니다.</small> : current ? <>
          <button onClick={() => select()}>완료</button>
          {!simple && <button aria-pressed={mode === 'title'} onClick={() => select(active,'title',true)}>제목</button>}
          {!simple && !gallery(current) && <button aria-pressed={mode === 'body'} onClick={() => select(active,'body',true)}>본문</button>}
          {!simple && <button onClick={() => show('image')}>이미지</button>}
          {current.image && !question(current) && <select aria-label="이미지 배치"
            value={current.layout || 'auto'} onChange={e => {
              setMode('')
              update({ layout: e.target.value as Layout })
            }}>
            {Object.entries(layouts).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </select>}
          <button disabled={index <= 0} aria-label="위로 이동" onClick={() => move(-1)}>↑</button>
          <button disabled={index === doc.blocks.length - 1} aria-label="아래로 이동" onClick={() => move(1)}>↓</button>
          <button onClick={() => show('options')}>블록 설정</button>
          <button onClick={() => insert(current.kind || 'text',current)}>복제</button>
          <button onClick={() => show('sections')}>순서</button>
          <button onClick={() => add(index)}>＋ 다음에 추가</button>
          <button className="hp-minus" onClick={() => removeSection(current)}>− 블록 삭제</button>
        </> : <>
          <button onClick={() => show('sections')}>블록 목록</button>
          <button onClick={() => add()}>＋ 블록 추가</button>
          <button onClick={() => show('settings')}>기본 설정 · 상담</button>
          <small>제목, 본문이나 이미지를 눌러 수정하세요.</small>
        </>}
        {publicUrl && !current && <a href={publicUrl} target="_blank" rel="noopener noreferrer">공개 화면 ↗</a>}
      </div>
      {failure && <div className="hp-result hp-failure" role="alert">{failure} <button disabled={busy || automatic} onClick={() => save(false)}>초안 저장 재시도</button></div>}
      {message && <div className="hp-result" role="status">{message}</div>}
      <div className="hp-stage" inert={busy}>
        <Landing doc={{ ...doc, blocks: shown }} images={images} editing={editing} mobile={mobile} />
      </div>
      <dialog ref={dialog} className={'hp-panel-' + panel} onClose={() => setPanel('')} onCancel={e => { if (busy) e.preventDefault() }}>
        <fieldset disabled={busy} className="hp-tools">
          <div className="hp-row">
            <b>{panel === 'versions' ? '공개 기록' : panel === 'library' ? '이미지 보관함' : panel === 'settings' ? '기본 설정 · 상담 연락처' : panel === 'sections' ? '블록 목록' : panel === 'add' ? '블록 추가' : label}</b>
            <button onClick={() => dialog.current?.close()}>닫기 ×</button>
          </div>
          {failure && <small role="alert">{failure}</small>}
          {panel === 'versions' && <Versions db={db} restore={restore} />}
          {panel === 'library' && <><button onClick={() => show('image')}>← 이미지 편집</button><Library db={db} images={images} choose={choose}/></>}
          {(panel === 'library' || panel === 'versions') && message && <small role="status">{message}</small>}
          {panel === 'add' && <>
            <small>{after < 0 ? '페이지 맨 위' : '‘' + nameOf(doc.blocks[after]).slice(0,24) + '’ 아래'}에 추가합니다.</small>
            <div className="hp-picker">{(Object.keys(kinds) as Kind[]).map(kind => {
              const Icon = icons[kind]
              return <button key={kind} onClick={() => insert(kind)}><span className={'hp-example ex-' + kind} aria-hidden="true"><Icon size={23} strokeWidth={1.6} /><i/><i/></span>{kinds[kind]}</button>
            })}</div>
          </>}
          {panel === 'sections' && <>
            <small>손잡이를 드래그하거나 화살표로 순서를 바꾸세요.</small>
            <button onClick={() => add(-1)}>＋ 맨 위에 추가</button>
          </>}
          {(panel === 'sections' || panel === 'add') && message && <small role="status">{message}</small>}
          {panel === 'sections' && doc.blocks.map((b,i) => <div className={'hp-row hp-order' + (drag === b.id ? ' moving' : '')} key={b.id}
            onDragOver={e => { if (drag) e.preventDefault() }}
            onDrop={e => {
              e.preventDefault()
              if (drag) change({blocks:reorder(doc.blocks,doc.blocks.findIndex(x => x.id === drag),i)})
              setDrag('')
            }}>
            <span draggable onDragStart={e => { e.dataTransfer.setData('text/plain',b.id); setDrag(b.id) }} onDragEnd={() => setDrag('')}><GripVertical size={20}/></span>
            <button onClick={() => {
              if (!b.visible) change({blocks:doc.blocks.map(item => item === b ? {...item,visible:true} : item)})
              dialog.current?.close()
              select(b.id, '', true)
            }}>{i + 1}　{nameOf(b)}{!b.visible && ' · 다시 표시'}</button>
            <div className="hp-actions">
              <button aria-label={i+1+'번째 위로'} disabled={!i} onClick={() => change({blocks:reorder(doc.blocks,i,i-1)})}>↑</button>
              <button aria-label={i+1+'번째 아래로'} disabled={i===doc.blocks.length-1} onClick={() => change({blocks:reorder(doc.blocks,i,i+1)})}>↓</button>
              <button aria-label={i + 1 + '번째 블록 다음에 추가'} onClick={() => add(i)}>＋</button>
              <button className="hp-minus" aria-label={i + 1 + '번째 섹션 삭제'} onClick={() => removeSection(b)}>−</button>
            </div>
          </div>)}
          {panel === 'settings' && <>
            <label>홈페이지 이름<input maxLength={50} value={doc.brand} onChange={e => change({ brand: e.target.value })} /></label>
            <label>카카오톡 1:1 채팅 주소<input placeholder="https://pf.kakao.com/…/chat" maxLength={500} value={doc.channel} onChange={e => change({ channel: e.target.value })} /></label>
            <label>출강 학원과 연락처<textarea rows={4} maxLength={1500} value={doc.phones} onChange={e => change({ phones: e.target.value })} /></label>
          </>}
          {panel === 'options' && current && <>
            {!decoration(current) && <>
              <label>{current.kind === 'button' ? '버튼 이름' : question(current) ? '질문' : '제목'}
                <input maxLength={100} value={current.title} onChange={e => update({title:e.target.value})} />
              </label>
              {current.kind === 'faq' && <label>답변<textarea maxLength={2500} rows={4} value={current.text} onChange={e => update({text:e.target.value,formats:[]})} /></label>}
              {!gallery(current) && current.kind !== 'faq' && <label>{current.kind === 'video' ? '유튜브 주소' : current.kind === 'button' ? '이동할 주소' : '자세히 보기 링크'}
                <input maxLength={500} value={current.link} onChange={e => update({ link: e.target.value })} placeholder="https://" /></label>}
              {!question(current) && <label>상단 메뉴 이름<input maxLength={14} value={current.menu ?? current.title.split('\n')[0].slice(0,14)} placeholder="비워두면 메뉴에서 제외" onChange={e => update({menu:e.target.value})} /></label>}
            </>}
            {gallery(current) && <label>사진 구성<select value={current.kind} onChange={e => update({kind:e.target.value as Kind})}>
              <option value="grid2">2열</option><option value="grid3">3열</option><option value="slides">슬라이드</option>
            </select></label>}
            {([
              ['width','너비',{wide:'넓게',medium:'보통',small:'좁게'}],
              ['align','정렬',{left:'왼쪽',center:'가운데',right:'오른쪽'}],
              ['tone','배경',{white:'흰색',gray:'회색',blue:'연파랑'}],
              ['spacing','위아래 여백',{tight:'좁게',normal:'보통',loose:'넓게'}],
            ] as const).map(([key,name,values]) => <div className="hp-choices" key={key}>
              <span>{name}</span>{Object.entries(values).map(([value,text]) =>
                <button key={value} aria-pressed={current[key] === value} onClick={() => update({[key]:current[key] === value ? undefined : value})}>{text}</button>)}
            </div>)}
            <button className="hp-primary" onClick={() => dialog.current?.close()}>완료</button>
            <button onClick={() => { update({ visible: false }); dialog.current?.close(); select() }}>섹션 숨기기</button>
            <button className="hp-minus" onClick={() => removeSection(current)}>섹션 삭제</button>
          </>}
          {panel === 'image' && current && <>
            <button onClick={() => show('library')}>이미지 보관함에서 선택</button>
            <label className="hp-drop" onDragOver={e => e.preventDefault()} onDrop={e => {
              e.preventDefault(); void upload(e.dataTransfer.files)
            }}>
              {images[current.image] && (
                // eslint-disable-next-line @next/next/no-img-element -- browser-local upload thumbnail
                <img alt="선택한 이미지" src={images[current.image]} />
              )}
              <span>{current.image ? '이미지 교체' : '이미지 선택 또는 끌어놓기'}</span>
              <small>JPG · PNG · WebP / 최대 15MB</small>
              <input type="file" multiple={gallery(current)} accept="image/png,image/jpeg,image/webp" onChange={e => { void upload(e.target.files); e.target.value = '' }} />
            </label>
            {gallery(current) ? <>
              <small>최대 12장까지 함께 선택할 수 있어요. 각 사진에 설명을 입력해 주세요.</small>
              {current.photos?.map((p,i,arr) => <div className="hp-photo" key={p.image}>
                {/* eslint-disable-next-line @next/next/no-img-element -- local image preview */}
                <img alt="" src={images[p.image]} />
                <label>{i+1}번 이미지 설명<input maxLength={200} value={p.alt} onChange={e => update({photos:arr.map(a => a === p ? {...p,alt:e.target.value} : a)})} /></label>
                <button aria-label={i+1+'번 사진 앞으로'} disabled={!i} onClick={() => {
                  const photos = arr.slice()
                  photos.splice(i-1,0,...photos.splice(i,1))
                  update({photos})
                }}>↑</button>
                <button className="hp-minus" aria-label={i+1+'번 사진 제거'} onClick={() => update({photos:arr.filter(a => a !== p)})}>−</button>
              </div>)}
            </> : <small>이미지 설명을 입력하면 제목 없이 사진만 올릴 수 있어요.</small>}
            {current.image && <>
              <button onClick={() => update({ image: '', alt: '' })}>이미지만 제거</button>
              <label>이미지 설명<input maxLength={200} value={current.alt} onChange={e => update({ alt: e.target.value })} /></label>
            </>}
            <button className="hp-primary" onClick={() => dialog.current?.close()}>완료</button>
            {message && <small role="status">{message}</small>}
          </>}
        </fieldset>
      </dialog>
    </div>
  )
}
