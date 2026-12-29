'use client'
import {Input as FieldInput} from '@/components/ui/input'
import { ActionControl, AlertMessage, ChoiceInput, NativePanel } from '@/components/ui/interaction'

import { postFiles, fileFields } from './post-media'
import { AutoTextarea } from '../auto-textarea'
import { HomepageSelect } from '../homepage-select'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { ArrowLeft, ArrowUpRight, Eye, History, Images as Gallery, Monitor, Plus, Smartphone, Upload, X } from 'lucide-react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { category, extras, koreanDate, newItem, removeItem, saveItem, sections, type Item, type Section } from './catalog'
import { loadImages, persist, safeLink, sampleWarning, type Document, type Images, type Snapshot } from './model'
import { audienceLabel, audienceOf, audienceError, isBoard, isPost, siteOnly, validateTargets, websiteBlocks, type ClassOption } from './audience'
import { useSaveNotice } from './save-notice'
import { useConfirmation } from './confirmation'
import { FilePicker } from './file-picker'
import { AudiencePicker } from './audience-picker'
import { BoardPreview } from './board-preview'
import { Library, Versions } from './recovery'
import { restored } from './changes'
import { Landing } from './landing'
import { Inbox, useReplyDrafts } from './inbox'
import { SiteLinks, PostCheck } from './post-check'
import { isVideo, Dashboard, itemTitle, ManagementNav, Records, type Filter, type Page } from './dashboard'
import type { DemoControls } from './demo-types'
import './management.css'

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

type Mode = 'edit' | 'library' | 'history' | 'preview' | 'settings'
type Props = { boardOnly?:boolean; db: SupabaseClient | null; initial: Snapshot; assets: Images; demo?: DemoControls; classes?: ClassOption[]; classError?: string }
type PostAction = { id: string; message: string }
const webConfirmation = {
  title: '홈페이지에 공개할까요?',
  detail: '등록하면 누구나 글과 첨부파일을 볼 수 있습니다.',
  action: '공개',
}
const fileTypes: Record<string, string> = { 'application/pdf': 'pdf', 'audio/mpeg': 'mp3' }
const date = (v?: string) => v ? new Date(v).toLocaleString('ko-KR', {
  timeZone: 'Asia/Seoul', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit',
}) : '없음'

export function Editor({ boardOnly=false,db, initial, assets, demo, classes = [], classError }: Props) {
  const { ask, confirmation } = useConfirmation()
  const drafts = useReplyDrafts()
  const [snapshot, setSnapshot] = useState(initial)
  const [images, setImages] = useState(assets)
  const [page, setPage] = useState<Page>('home')
  const [filter, setFilter] = useState<Filter>('all')
  const [item, setItem] = useState<Item>()
  const [mode, setMode] = useState<Mode>()
  const [settings, setSettings] = useState(initial.doc)
  const [busy, setBusy] = useState(false)
  const { notify, toast } = useSaveNotice()
  const [showExtras, setShowExtras] = useState(false)
  const [error, setError] = useState('')
  const [attachments, setAttachments] = useState<File[]>([])
  const [photo, setPhoto] = useState<string>()
  const [dirty, setDirty] = useState(false)
  const [mobile, setMobile] = useState(false)
  const [courseView, setCourseView] = useState(false)
  const workspace = useRef<HTMLDivElement>(null)
  const navigating = useRef(false)
  const dialog = useRef<HTMLDialogElement>(null)
  const closeButton = useRef<HTMLButtonElement>(null)
  const libraryButton = useRef<HTMLButtonElement>(null)
  const libraryReturn = useRef<{ top: number; selected: boolean } | null>(null)
  const uploaded = useRef(new Set(Object.keys(assets)))
  const { doc } = snapshot
  const rows: Item[] = doc.blocks
  const schools = rows.filter(b => category(b) === 'academy')
  const key = item && category(item)
  const existing = rows.some(b => b.id === item?.id)
  const unanswered = !boardOnly && demo ? demo.questions.filter(q => q.answer === null).length : undefined
  const changes = snapshot.sitePending ?? (!snapshot.live || !!snapshot.updated && Date.parse(snapshot.updated) > Date.parse(snapshot.live))
  const board = item && isBoard(item)
  const isEntry = item && isPost(item)
  const posted = demo?.posted ?? snapshot.posted ?? rows.filter(b => isPost(b) && b.visible && !b.pending)
  const archive=!['home','questions','live','notice','resource','video','posts'].includes(page)
  const onBoard = !archive || page === 'review' || page === 'faq'
  const currentPost = isEntry && posted.find(b => b.id === item.id)
  const preview = { ...doc, blocks: [...siteOnly(doc).blocks, ...posted] }

  useEffect(() => {
    if (!dirty && !busy) return
    function warn(e: BeforeUnloadEvent) {
      e.preventDefault()
      e.returnValue = ''
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty, busy])


  useLayoutEffect(() => {
    const panel = workspace.current
    if (!navigating.current || !panel) return
    navigating.current = false
    const heading = panel.querySelector('h2')
    if (heading) {
      heading.tabIndex = -1
      heading.focus({ preventScroll: true })
    }
    const { top, width } = panel.getBoundingClientRect()
    if (top < 0 || width <= 710) panel.scrollIntoView?.({ block: 'start' })
  }, [page, filter])

  useLayoutEffect(() => {
    const panel = dialog.current
    if (!mode || !panel) return
    if (!panel.open) panel.showModal()
    const previous = libraryReturn.current
    if (mode === 'edit' && previous) {
      libraryReturn.current = null
      panel.scrollTop = previous.top
      libraryButton.current?.focus({ preventScroll: true })
      if (previous.selected) libraryButton.current?.scrollIntoView?.({ block: 'start' })
    } else {
      panel.scrollTop = 0
      if (mode === 'library') closeButton.current?.focus({ preventScroll: true })
    }
  }, [mode])

  function go(next: Page, status: Filter = 'all') {
    navigating.current = page !== next || filter !== status
    setPage(next)
    setFilter(status)
    notify('')
    setError('')
  }
  function show(next: Mode, entry?: Item) {
    notify('')
    setError('')
    setDirty(false)
    setItem(entry)
    setShowExtras(!!entry?.link || !!entry?.image)
    setMode(next)
    setAttachments([])
    setPhoto(undefined)
    if (next === 'preview') setCourseView(false)
    if (next === 'settings') setSettings(doc)
  }
  function close() {
    dialog.current?.close()
    setMode(undefined)
    setError('')
    setDirty(false)
    setPhoto(undefined)
    setAttachments([])
  }
  function cancel() {
    if (busy) return
    if (mode === 'library') {
      setMode('edit')
      return
    }
    if (dirty) return ask({
      title: '저장하지 않고 닫을까요?', detail: '수정한 내용은 사라집니다.',
      action: '저장 안 함', destructive: true, onConfirm: close,
    })
    close()
  }
  async function run(action: () => Promise<void>) {
    if (busy) return
    setBusy(true)
    notify('')
    setError('')
    try {
      await action()
    } catch (e) {
      setError(e instanceof Error ? e.message : '처리하지 못했습니다. 다시 시도해 주세요.')
      if (dialog.current) dialog.current.scrollTop = 0
    } finally { setBusy(false) }
  }
  async function commit(next: Document, publish = false, files = images, post?: PostAction) {
    if (publish && !post) validateTargets(siteOnly(next))
    const updated = new Date().toISOString()
    const timestamp = post
      ? { updated: snapshot.updated, live: snapshot.live, sitePending: changes }
      : { updated, live: publish ? updated : snapshot.live, sitePending: !publish }
    const draft = { doc: next, revision: snapshot.revision, ...timestamp }
    const postId = publish ? post?.id : undefined
    let revision: string
    if (demo) {
      revision = await demo.save(draft, files, publish, postId)
    } else if (db) {
      revision = await persist(db, draft, files, publish, uploaded.current, postId)
    } else throw new Error('저장할 수 없는 화면입니다.')
    let livePosts = posted
    if (postId) {
      const entry: Item | undefined = next.blocks.find(b => b.id === postId)
      livePosts = posted.filter(b => b.id !== postId)
      if (entry?.visible) livePosts.push(entry)
    }
    setSnapshot({ ...draft, revision, posted: livePosts })
    setImages(files)
    close()
    notify(post?.message ?? (publish ? '변경사항을 반영했습니다.'
      : '초안 저장 완료'))
  }
  function patch(values: Partial<Item>) {
    if (item) setItem({ ...item, ...values })
    setDirty(true)
  }
  function field(k: string, value: string) {
    patch({ fields: { ...item?.fields, [k]: value } })
  }
  function edit(b: Item) {
    // Legacy questions were classified by the Q. prefix, which can change during editing.
    show('edit', !b.section && !isBoard(b) && category(b) === 'faq' ? { ...b, section: 'faq' } : b)
  }
  function add(section: Section | 'video') {
    const entry = newItem(section==='video'?'resource':section)
    if (isBoard(entry)) {
      entry.fields = { date: koreanDate(), listing:'locked', ...(section==='video'?{video:'yes'}:{}) }
      entry.audience = {...audienceOf(entry),parents:true}
    }
    edit(entry)
  }
  function remove(b: Item) {
    const post = isPost(b)
    ask({
      title: post ? (b.visible ? '게시한 글을 삭제할까요?' : '글을 삭제할까요?') : '초안에서 삭제할까요?',
      detail: itemTitle(b) + (post && b.visible ? b.pending ? '\n게시 중인 원본과 수정본이 모두 삭제됩니다.' : '\n모든 게시 위치에서 삭제됩니다.' : ''),
      action: '삭제', destructive: true,
      onConfirm: () => void run(() => commit(removeItem(doc, b.id), post, images,
        post ? { id: b.id, message: '글을 삭제했습니다.' } : undefined)),
    })
  }
  function toggle(b: Item) {
    if (!b.visible && isPost(b) && (b.pending || (b.section === 'review' && b.fields?.approved !== 'yes'))) return edit(b)
    const apply = () => void run(async () => {
      const next = { ...b, visible: !b.visible }
      const error = audienceError(next, classes)
      if (error) throw new Error(error)
      if (isPost(b)) {
        // A withdrawn post may have a pending edit with no title or a stale class.
        const updated = next.visible ? saveItem(doc, next) :
          { ...doc, blocks: rows.map(row => row.id === b.id ? next : row) }
        await commit(updated, true, images, { id: b.id, message: next.visible ? '글을 게시했습니다.' : '글을 숨겼습니다.' })
      } else await commit(saveItem(doc, next))
    })
    if (category(b) === 'academy' && b.visible && rows.some(r => r.visible && r.fields?.academy === b.id)) {
      return ask({ title: '학원을 숨길까요?', detail: '이 학원의 시간표도 함께 숨겨집니다.', action: '숨기기', onConfirm: apply })
    }
    if (isPost(b)) {
      if (b.visible) return ask({ title: '게시한 글을 숨길까요?', detail: '모든 게시 위치에서 즉시 내려갑니다.', action: '숨기기', onConfirm: apply })
      if (isBoard(b) && audienceOf(b).web) return ask({ ...webConfirmation, onConfirm: apply })
      return ask({ title: '다시 게시할까요?', detail: audienceLabel(b, classes), action: '게시', onConfirm: apply })
    }
    apply()
  }
  function submitForm(temporary: boolean) {
    if (!item || !isPost(item)) return void run(() => save())
    const entry = item.section === 'review'
      ? { ...item, fields: { ...item.fields, approved: temporary ? 'no' : 'yes' } }
      : item
    if (temporary) return void run(() => save({ ...entry, visible: !!currentPost, pending: true }))
    const post = { ...entry, visible: true }
    delete post.pending
    const submit = () => void run(() => save(post))
    if (isBoard(post) && audienceOf(post).web && !audienceError(post, classes)) {
      return ask({ ...webConfirmation, onConfirm: submit })
    }
    submit()
  }
  async function save(entry = item) {
    if (mode === 'settings') {
      if (!settings.brand.trim() || (settings.channel && !safeLink(settings.channel, true))) {
        throw new Error('홈페이지 이름과 카카오 채팅 주소를 확인해 주세요.')
      }
      await commit(settings)
      return
    }
    if (!entry) return
    const error = audienceError(entry, classes)
    if (error) throw new Error(error)
    if (isBoard(entry)) {
      const [link = '', ...extraLinks] = [entry.link, ...(entry.extraLinks ?? [])].filter(Boolean)
      entry = { ...entry, link, extraLinks }
    }
    let next = saveItem(doc, entry, attachments.length > 0)
    for (const file of attachments) {
      if (!fileTypes[file.type] || file.size > 10 * 1024 * 1024)
        throw new Error(file.name + ' · 10MB 이하 PDF 또는 MP3를 선택하세요.')
    }
    // Retain successful uploads if a later file or the document save fails.
    for (const attachment of attachments) {
      const name = crypto.randomUUID() + '.' + fileTypes[attachment.type]
      if (demo) await demo.upload(name, attachment)
      else if (db) {
        const result = await db.storage.from('homepage-files').upload(name, attachment, { cacheControl: '0', upsert: false })
        if (result.error) throw new Error('첨부파일을 저장하지 못했습니다.')
      } else throw new Error('파일을 저장할 수 없습니다.')
      entry = { ...entry, ...fileFields(entry.fields, [...postFiles(entry), { file: name, filename: attachment.name }]) }
      setItem(entry)
      setAttachments(current => current.slice(1))
    }
    if (attachments.length) next = saveItem(doc, entry)
    const files = photo && entry.image ? { ...images, [entry.image]: photo } : images
    if (isPost(entry)) {
      const message = entry.pending ? currentPost ? '수정본을 임시저장했습니다.' : '임시저장했습니다.'
        : entry.section === 'review' ? '후기를 게시했습니다.' : currentPost ? '게시글을 수정했습니다.' : '글을 등록했습니다.'
      await commit(next, !entry.pending, files, { id: entry.id, message })
    } else await commit(next, false, files)
  }
  async function downloadPreview(file: string, title: string) {
    if (demo) return demo.download(file, title)
    if (!db || !/^[a-f0-9-]{36}[.](pdf|mp3)$/.test(file)) throw new Error()
    const result = await db.storage.from('homepage-files').download(file, {}, { cache: 'no-store' })
    if (result.error) throw result.error
    const a = document.createElement('a')
    a.download = title || file
    a.href = URL.createObjectURL(result.data)
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 30000)
  }
  const feedback = error && <AlertMessage className="hm-state hm-error">{error}</AlertMessage>
  const title = mode === 'edit' && key ? (item&&isVideo(item)?'복습 영상':sections[key]) + (existing ? ' 수정' : ' 등록')
    : mode === 'settings' ? '기본 설정' : mode === 'preview' ? '초안 미리보기'
    : mode === 'history' ? '공개 기록' : '이미지 보관함'
  return <div className="hm">
    {confirmation}
    {toast}
    <div className="hm-head hm-top">
      <div>
        <div className="hm-title-row">
          <h1>홈페이지 관리</h1>
          <a className="hm-live-link" href="https://chujihye.com/" target="_blank" rel="noopener noreferrer"
            aria-label="홈페이지 열기 (새 탭)" title="홈페이지 열기 (새 탭)">
            <span>홈페이지</span><ArrowUpRight size={18} aria-hidden />
          </a>
        </div>
        {!onBoard && <div className="hm-revision">
          <b data-changed={!!changes}>{changes ? '보관본 변경 있음' : '보관본 저장됨'}</b>
          <small>최근 저장 {date(snapshot.updated)}</small>
          <small>최근 반영 {date(snapshot.live)}</small>
        </div>}
      </div>
      {!onBoard && <div className="hm-tools">
        <ActionControl disabled={busy} onClick={() => show('history')}><History size={17} />공개 기록</ActionControl>
        <ActionControl disabled={busy} onClick={() => show('preview')}><Eye size={17} />미리보기</ActionControl>
        <ActionControl className="primary" disabled={busy} onClick={() => {
          const sample = sampleWarning(siteOnly(doc))
          ask({
            title: '기존 보관본을 갱신할까요?', detail: [sample, '운영 홈페이지의 시즌 콘텐츠와 게시판 글은 변경되지 않습니다.'].filter(Boolean).join('\n'), action: '반영',
            onConfirm: () => void run(() => commit(doc, true)),
          })
        }}><Upload size={16} />보관본 반영</ActionControl>
      </div>}
    </div>
    <div ref={workspace} className="hm-workspace" inert={busy}>
      <ManagementNav boardOnly={boardOnly} go={go} page={page} pending={unanswered} />
      {!mode && feedback}
      <div className="hm-content">
        {archive&&<p className="hm-guide">이전 사이트 자료입니다. 수정해도 현재 홈페이지의 시즌 콘텐츠는 바뀌지 않습니다.</p>}
        {page === 'live' ? <SiteLinks/> : page === 'home' ? <Dashboard posted={posted} doc={doc} classes={classes} go={go} edit={edit} add={add} />
          : page === 'questions' ? (!boardOnly && demo && <Inbox drafts={drafts} db={null} demo={demo} />)
          : page === 'settings' ? <>
            <div className="hm-head hm-heading"><h2>기본 설정</h2><ActionControl onClick={() => show('settings')}>정보 수정</ActionControl></div>
            <dl className="hm-settings">
              <div><dt>홈페이지 이름</dt><dd>{doc.brand}</dd></div>
              <div><dt>카카오톡 상담</dt><dd>{doc.channel || '채널 준비 중'}</dd></div>
              <div><dt>추가 연락처</dt><dd>{doc.phones || '등록한 연락처가 없습니다.'}</dd></div>
            </dl>
          </> : <Records posted={posted} key={page + filter} classes={classes} page={page} doc={doc} go={go} initialFilter={filter} images={images}
            edit={edit} add={add} toggle={toggle} remove={remove} />}
      </div>
    </div>
    {mode && <NativePanel ref={dialog} aria-labelledby="hm-dialog-title" className={'hm-panel hp-editor ' + mode}
      onCancel={e => { if (e.target === e.currentTarget) { e.preventDefault(); cancel() } }}>
      <fieldset disabled={busy} className="hp-tools">
        <div className="hm-head hm-modal-head">
          <h2 id="hm-dialog-title">{title}</h2>
          {mode === 'preview' && !courseView && <div className="hm-tools">
            <ActionControl onClick={() => setMobile(false)} aria-pressed={!mobile} aria-label="PC 화면"><Monitor size={18} /></ActionControl>
            <ActionControl onClick={() => setMobile(true)} aria-pressed={mobile} aria-label="모바일 화면"><Smartphone size={18} /></ActionControl>
          </div>}
          <ActionControl ref={closeButton} onClick={cancel} aria-label={mode === 'library' ? '편집으로 돌아가기' : '닫기'}>
            {mode === 'library' ? <><ArrowLeft size={17} />돌아가기</> : <X size={18} />}
          </ActionControl>
        </div>
        {feedback}
        {mode === 'preview' ? <>
          <div className="hm-preview-switch" role="group" aria-label="미리 볼 화면">
            <ActionControl aria-pressed={!courseView} onClick={() => setCourseView(false)}>홈페이지</ActionControl>
            <ActionControl aria-pressed={courseView} onClick={() => setCourseView(true)}>내 수업</ActionControl>
          </div>
          {courseView
            ? <BoardPreview doc={preview} images={images} classes={classes} error={classError} download={downloadPreview}/>
            : <Landing doc={{...preview, blocks: websiteBlocks(preview.blocks)}} images={images} mobile={mobile} demo={demo} download={downloadPreview}/>}
        </>
          : mode === 'history' ? <Versions db={db} demo={demo} restore={version => ask({
            title: '이 버전으로 초안을 바꿀까요?',
            detail: '게시판 글과 숨긴 항목은 유지됩니다.',
            action: '초안 복원',
            onConfirm: () => void run(async () => {
              const loaded = db && !demo ? await loadImages(db, version) : {}
              Object.keys(loaded).forEach(id => uploaded.current.add(id))
              await commit(restored(doc, version), false, { ...images, ...loaded })
            }),
          })} /> : mode === 'library' ? <Library db={db} demo={demo} images={images} choose={(id, src) => {
            if (libraryReturn.current) libraryReturn.current.selected = true
            uploaded.current.add(id)
            setImages(prev => ({ ...prev, [id]: src }))
            setPhoto(undefined)
            patch({ image: id, alt: '' })
            setMode('edit')
          }} /> : <form onSubmit={e => {
            e.preventDefault()
            const button = (e.nativeEvent as SubmitEvent).submitter
            submitForm(!!isEntry && button?.getAttribute('value') !== 'post')
          }} onChange={e => { if (!(e.target instanceof HTMLInputElement && e.target.type === 'file')) setDirty(true) }}>
            {mode === 'settings' ? <>
              <label>홈페이지 이름<FieldInput required maxLength={50} value={settings.brand}
                onChange={e => setSettings({ ...settings, brand: e.target.value })} /></label>
              <label>카카오톡 채팅 주소<FieldInput type="url" placeholder="https://pf.kakao.com/…/chat" value={settings.channel}
                onChange={e => setSettings({ ...settings, channel: e.target.value.trim() })} />
                <small>카카오톡 채널 또는 오픈채팅 링크</small>
              </label>
              <label>추가 연락처<AutoTextarea rows={4} value={settings.phones} onChange={e => setSettings({ ...settings, phones: e.target.value })} /></label>
            </> : item && key && <>
              {board&&<h3>① 기본 정보</h3>}
              <label>{key === 'academy' ? '학원명' : key === 'profile' ? '이름 또는 소개 제목' : key === 'schedule' ? '강좌명' : key === 'faq' ? '질문' : '제목'}
                <AutoTextarea rows={key === 'banner' ? 2 : 1} required={key === 'academy' || key === 'faq' || board} maxLength={150} value={item.title}
                  onChange={e => patch({ title: e.target.value })} />
              </label>
              {key==='resource'&&<label className="hm-video"><ChoiceInput type="checkbox" checked={item.fields?.video==='yes'}
                onChange={e=>field('video',e.target.checked?'yes':'no')}/>복습 영상으로 분류</label>}
              {Object.keys(extras[key]).length > 0 && <div className="hm-fields">
                {Object.entries(extras[key]).map(([k, name]) => {
                  const required = (key === 'academy' && k === 'area') ||
                    (key === 'schedule' && !!item.section && ['academy', 'day', 'time'].includes(k))
                  return <label key={k} data-wide={['author', 'career', 'address', 'map', 'academy', 'book'].includes(k)}>
                    {name}{required && ' (필수)'}
                    {k === 'academy' ? <HomepageSelect label={name} required={required} value={item.fields?.academy || ''}
                      onChange={v => field(k, v)} options={[
                        {value:'', label:schools.length ? '학원 선택' : '출강 학원을 먼저 등록하세요'},
                        ...schools.map(b => ({value:b.id, label:[b.fields?.area, b.title, !b.visible && '(숨김)'].filter(Boolean).join(' ')})),
                      ]}/> : k === 'pin' ?
                      <HomepageSelect label={name} value={item.fields?.[k] || 'no'} onChange={v => field(k, v)}
                        options={[
                          {value:'no', label:'고정 안 함'},
                          {value:'yes', label:'상단 고정'},
                        ]}/>
                      : <FieldInput required={required} maxLength={400}
                        type={['start', 'end', 'date'].includes(k) ? 'date' : k === 'map' ? 'url' : k === 'phone' ? 'tel' : 'text'}
                        value={item.fields?.[k] || ''} onChange={e => field(k, e.target.value)} />}
                  </label>
                })}
              </div>}
              {board&&<h3>② 콘텐츠</h3>}
              <label>{key === 'faq' ? '답변' : '내용'}
                <AutoTextarea rows={4} required={key === 'faq'} maxLength={2500} value={item.text} onChange={e => patch({ text: e.target.value, formats: [] })} />
              </label>
              {key === 'faq' && !showExtras ? <ActionControl type="button" className="hm-add-extras" onClick={() => setShowExtras(true)}>
                <Plus size={16} aria-hidden />링크·이미지 추가
              </ActionControl> : <>
                <label>{key === 'academy' || key === 'schedule' ? '수강 신청 링크' : key === 'book' ? '구매 링크' : isVideo(item)?'영상 링크':'관련 링크'}
                  <FieldInput type="url" value={item.link} onChange={e => patch({ link: e.target.value.trim() })} placeholder="https://" />
                </label>
                {board && <>
                  {item.extraLinks?.map((url, index) => <div key={index} className="hm-files">
                    <label>{isVideo(item) ? '영상 링크' : '관련 링크'} {index + 2}
                      <FieldInput type="url" value={url} placeholder="https://" onChange={e =>
                        patch({ extraLinks: item.extraLinks?.map((v,i) => i === index ? e.target.value.trim() : v) })} />
                    </label>
                    <ActionControl type="button" onClick={() => patch({extraLinks: item.extraLinks?.filter((_,i) => i !== index)})}>
                      링크 {index + 2} 삭제
                    </ActionControl>
                  </div>)}
                  <ActionControl type="button" className="hm-add-extras" onClick={() => patch({extraLinks: [...(item.extraLinks ?? []), '']})}>
                    <Plus size={16} aria-hidden />{isVideo(item) ? '영상 링크 추가' : '링크 추가'}
                  </ActionControl>
                  <div className="hm-files">
                    <FilePicker kind="attachment" pending={attachments} saved={postFiles(item)}
                      onPick={files => { setAttachments(current => [...current, ...files]); setDirty(true) }}
                      onRemove={(index, pending) => {
                        if (pending) setAttachments(current => current.filter((_,i) => i !== index))
                        else patch(fileFields(item.fields, postFiles(item).filter((_,i) => i !== index)))
                      }} />
                  </div>
                </>}
                <div className="hm-files">
                  <FilePicker kind="image" hasImage={!!item.image} onPick={file => void run(async () => {
                    setPhoto(await compress(file))
                    patch({ image: crypto.randomUUID() + '.webp', alt: '' })
                  })}>
                    <ActionControl ref={libraryButton} type="button" onClick={() => {
                      libraryReturn.current = { top: dialog.current?.scrollTop ?? 0, selected: false }
                      setMode('library')
                    }}><Gallery size={17} aria-hidden />이미지 보관함</ActionControl>
                  </FilePicker>
                  {item.image && <>
                    <div className="hm-photo">
                      {(photo || images[item.image]) && (
                        // eslint-disable-next-line @next/next/no-img-element -- private browser image
                        <img data-image={item.image} src={photo || images[item.image]} alt="선택한 이미지" />
                      )}
                      <ActionControl type="button" aria-label="사진 제거" title="사진 제거"
                        onClick={() => { setPhoto(undefined); patch({ image: '', alt: '' }) }}><X size={17} /></ActionControl>
                    </div>
                    <label>이미지 설명<FieldInput value={item.alt} onChange={e => patch({ alt: e.target.value })} /></label>
                  </>}
                </div>
              </>}
              {board&&<h3>③ 공개 설정과 열람 대상</h3>}
              {board && <AudiencePicker value={audienceOf(item)} listed={item.fields?.listing==='locked'}
                onChange={(audience,listed) => patch({audience,...(listed===undefined?{}:{fields:{...item.fields,listing:listed?'locked':'none'}})})}
                classes={classes} error={classError} />}
              {board&&<PostCheck item={item} classes={classes} image={photo||images[item.image]} attachments={attachments}/>}
            </>}
            {isEntry ? <div className="hm-form-end hm-post-actions">
              {board&&<small>등록·수정 완료 시 바로 게시됩니다.</small>}
              {key === 'review' && <small>이름·사진 공개 동의를 확인해 주세요.</small>}
              <ActionControl type="submit" formNoValidate value="draft">임시저장</ActionControl>
              <ActionControl type="submit" value="post" className="primary">
                {busy ? '처리 중…' : key === 'review' ? '승인 후 게시' : currentPost ? '수정 완료' : '등록'}
              </ActionControl>
            </div> : <div className="hm-form-end">
              {item && <label className="hm-check">
                <ChoiceInput type="checkbox" checked={item.visible}
                  onChange={e => patch({ visible: e.target.checked })} />홈페이지에 표시
              </label>}
              <ActionControl type="submit" className="primary">{busy ? '처리 중…' : '초안 저장'}</ActionControl>
            </div>}
          </form>}
      </fieldset>
    </NativePanel>}
  </div>
}
