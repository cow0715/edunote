import { HomepageSelect } from '../homepage-select'
import { useState } from 'react'
import {
  ArrowUpRight, BookOpen, CalendarDays, ChevronRight, Eye, EyeOff, FileText,
  House, LayoutDashboard, MessageSquareText, Megaphone, Paperclip, PenLine, Pin,
  Plus, Search, Settings2, Trash2,
} from 'lucide-react'
import { category, koreanDate, publicItems, sections, type Item, type Section } from './catalog'
import { audienceLabel, audienceOf, isBoard, isPost, type ClassOption } from './audience'
import type { Document, Images } from './model'

export type Page = Section | 'home' | 'questions' | 'settings'
export type Filter = 'all' | 'visible' | 'hidden' | 'pending' | 'draft' | 'web' | 'course'
type Go = (page: Page, filter?: Filter) => void

const groups: { name: string; short?: string; icon: typeof House; pages: Page[] }[] = [
  { name: '운영 현황', short: '현황', icon: LayoutDashboard, pages: ['home'] },
  { name: '질문 관리', short: '질문', icon: MessageSquareText, pages: ['questions'] },
  { name: '게시판', icon: Megaphone, pages: ['notice', 'resource', 'review', 'faq'] },
  { name: '수업 안내', short: '수업', icon: BookOpen, pages: ['schedule', 'academy', 'course', 'book'] },
  { name: '홈 화면', icon: House, pages: ['banner', 'profile', 'info'] },
  { name: '기본 설정', short: '설정', icon: Settings2, pages: ['settings'] },
]

export function ManagementNav({ page, pending, go }: { page: Page; pending?: number; go: Go }) {
  const group = groups.find(g => g.pages.includes(page))
  return <nav aria-label="홈페이지 관리 메뉴">
    <div className="hm-tabs">{groups.map(({ name, short, icon: Icon, pages }) =>
      <button key={name} aria-label={pages[0] === 'questions' && pending ? name + ' 미답변 ' + pending + '건' : name}
        aria-pressed={pages.includes(page)} onClick={() => go(pages[0])}>
        <Icon size={17} aria-hidden />
        {short ? <><span className="hm-long">{name}</span><span className="hm-short">{short}</span></> : name}
        {pages[0] === 'questions' && !!pending && <span className="hm-badge">{pending}</span>}
      </button>)}
    </div>
    {group && group.pages.length > 1 && <div className="hm-subtabs">
      {group.pages.map(key => <button key={key} aria-pressed={page === key} onClick={() => go(key)}>
        {sections[key as Section]}
      </button>)}
    </div>}
  </nav>
}

export function itemTitle(b: Item) {
  return b.title || b.alt || b.text.slice(0, 45) || sections[category(b)]
}

function schoolName(rows: Item[], b: Item) {
  if (!b.fields?.academy) return ''
  const school = rows.find(a => a.id === b.fields?.academy)
  return [school?.fields?.area, school?.title].filter(Boolean).join(' ')
}

function summary(rows: Item[], b: Item) {
  const f = b.fields || {}
  const note = {
    banner: [f.start && f.start + ' 시작', f.end && f.end + ' 종료'],
    schedule: [schoolName(rows, b), [f.day, f.time].filter(Boolean).join(' '), f.start && f.start + ' 개강', f.status],
    academy: [f.area, f.phone, f.address],
    notice: [f.category, f.date],
    book: [f.period],
    course: [f.period, f.book],
    review: [f.author, f.approved === 'yes' ? '승인 완료' : '승인 대기'],
    resource: [f.category, f.date, f.filename],
    faq: [], info: [], profile: [f.career],
  }
  return note[category(b)].filter(Boolean).join(' · ') || b.text
}

function visibility(b: Item, shown: Set<string>) {
  if (!b.visible) return '숨김'
  if (isPost(b)) return '게시 중'
  if (shown.has(b.id)) return '표시'
  if (category(b) === 'banner') return (b.fields?.start || '') > koreanDate() ? '게시 예정' : '게시 종료'
  if (category(b) === 'schedule') return '학원 숨김'
  return '승인 대기'
}

function postSummary(b: Item, classes?: ClassOption[]) {
  // Targets on an edited draft can differ from the live version.
  if (b.pending && b.visible) return '원본 게시 중 · 수정본 있음'
  if (!isBoard(b)) return b.pending ? '임시저장' : ''
  return (b.pending ? '임시저장 · ' : '') + audienceLabel(b, classes)
}

type CollectionProps = {
  doc: Document
  classes?: ClassOption[]
  go: Go
  edit: (item: Item) => void
  add: (key: Section) => void
}

export function Dashboard({ doc, pending, go, edit, add, classes }: CollectionProps & { pending?: number }) {
  const rows: Item[] = doc.blocks
  const visible = publicItems(doc)
  const unapproved = rows.filter(b => category(b) === 'review' && b.fields?.approved !== 'yes')
  const notices = rows.filter(b => category(b) === 'notice')
    .sort((a, b) => (b.fields?.date || '').localeCompare(a.fields?.date || ''))
  const schedule = visible.filter(b => category(b) === 'schedule')
    .sort((a, b) => (a.fields?.start || '').localeCompare(b.fields?.start || ''))
  const schools = visible.filter(b => category(b) === 'academy')
  const resources = rows.filter(b => category(b) === 'resource')
  const stats = [
    { name: '미답변 질문', value: pending ?? '—', to: 'questions', filter: 'pending' },
    { name: '승인 대기 후기', value: unapproved.length, to: 'review', filter: 'pending' },
    { name: '출강 학원', value: schools.length, to: 'academy', filter: 'visible' },
    { name: '자료실', value: resources.length, to: 'resource', filter: 'all' },
  ] as const
  return <>
    <div className="hm-head hm-heading">
      <h2>운영 현황</h2>
      <div className="hm-tools">
        <button onClick={() => add('resource')}><Plus size={16} />자료 등록</button>
        <button onClick={() => add('notice')}><PenLine size={16} />공지 작성</button>
      </div>
    </div>
    <div className="hm-stats">{stats.map(({ name, value, to, filter }) =>
      <button key={to} onClick={() => go(to, filter)}>
        <span>{name}<ChevronRight size={15} /></span>
        <strong data-active={filter === 'pending' && !!value && value !== '—'}>{value}</strong>
      </button>)}
    </div>
    <div className="hm-columns">
      <section aria-label="최근 공지사항">
        <div className="hm-head">
          <h3><Megaphone size={17} />최근 공지사항</h3>
          <button className="hm-link" onClick={() => go('notice')}>전체 보기<ChevronRight size={15} /></button>
        </div>
        {notices.slice(0, 4).map(b => <button key={b.id} className="hm-brief" onClick={() => edit(b)}>
          <span>
            <b>{b.fields?.pin === 'yes' && <Pin size={14} aria-label="상단 고정" />}{itemTitle(b)}</b>
            <small className="hm-target">{!b.visible && !b.pending && '숨김 · '}{postSummary(b, classes)}</small>
            <small>{[b.fields?.category, b.fields?.date].filter(Boolean).join(' · ')}</small>
          </span>
          <ChevronRight size={16} />
        </button>)}
        {!notices.length && <button className="hm-start" onClick={() => add('notice')}><Plus size={16} />첫 공지 작성</button>}
      </section>
      <section aria-label="출강 시간표">
        <div className="hm-head">
          <h3><CalendarDays size={17} />출강 시간표</h3>
          <button className="hm-link" onClick={() => go('schedule')}>전체 보기<ChevronRight size={15} /></button>
        </div>
        {schedule.slice(0, 4).map(b => <button key={b.id} className="hm-brief" onClick={() => edit(b)}>
          <span>
            <b>{schoolName(rows, b) || itemTitle(b)}</b>
            <small>{[b.fields?.day, b.fields?.time, b.fields?.start && b.fields.start + ' 개강'].filter(Boolean).join(' · ') || b.text}</small>
          </span>
          {b.fields?.status && <em>{b.fields.status}</em>}
          <ChevronRight size={16} />
        </button>)}
        {!schedule.length && <button className="hm-start" onClick={() => schools.length ? add('schedule') : go('academy')}>
          <Plus size={16} />{schools.length ? '시간표 등록' : '출강 학원 먼저 등록'}
        </button>}
      </section>
    </div>
  </>
}

const writeLabels: Partial<Record<Section, string>> = {
  notice: '공지 작성', resource: '자료 등록', review: '후기 작성', faq: '질문 작성',
}

const help: Partial<Record<Section, string>> = {
  banner: '게시 기간이 겹치면 최신 배너가 우선합니다.',
}

export function Records({ doc, page, initialFilter, images, go, edit, add, toggle, remove, classes }: CollectionProps & {
  page: Section; initialFilter: Filter; images: Images
  toggle: (item: Item) => void; remove: (item: Item) => void
}) {
  const [filter, setFilter] = useState(initialFilter)
  const [query, setQuery] = useState('')
  const rows: Item[] = doc.blocks
  const shown = new Set(publicItems(doc).map(b => b.id))
  const board = page === 'notice' || page === 'resource'
  const post = board || page === 'review' || page === 'faq'
  const entries = rows.filter(b => category(b) === page)
  const term = query.trim().toLowerCase()
  const list = entries.filter(b => {
    const needsApproval = page === 'review' && b.fields?.approved !== 'yes'
    if (filter === 'pending' && !needsApproval) return false
    if (filter === 'draft' && !b.pending) return false
    const active = post ? b.visible && (!needsApproval || b.pending) : shown.has(b.id)
    if (filter === 'visible' && !active) return false
    if (filter === 'hidden' && (active || needsApproval || (post && b.pending))) return false
    if (b.pending && (filter === 'web' || filter === 'course')) return false
    if (filter === 'web' && (!active || (!audienceOf(b).web && b.fields?.listing!=='locked'))) return false
    if (filter === 'course' && (!active || audienceOf(b).course === 'off')) return false
    if (!term) return true
    const targets = board ? audienceOf(b).classIds : []
    if (targets.length && classes?.some(c => targets.includes(c.id) && c.name.toLowerCase().includes(term))) return true
    return [b.title, b.text, b.alt, schoolName(rows, b), board ? audienceLabel(b, classes) : '',
      ...Object.values(b.fields || {})].join(' ').toLowerCase().includes(term)
  })
  if (board) list.sort((a, b) => Number(b.fields?.pin === 'yes') - Number(a.fields?.pin === 'yes')
    || (b.fields?.date || '').localeCompare(a.fields?.date || ''))
  // New reviews and FAQs are appended in the document. Keep public order intact.
  if (page === 'review' || page === 'faq') list.reverse()
  const needsSchool = page === 'schedule' && !rows.some(b => category(b) === 'academy')
  return <>
    <div className="hm-head hm-heading">
      <h2>{sections[page]} <small aria-live="polite" aria-atomic="true">
        {(term || filter !== 'all') && list.length + '건 / 전체 '}{entries.length}건
      </small></h2>
      <button className="primary" onClick={() => needsSchool ? go('academy') : add(page)}>
        {needsSchool ? <>학원 관리<ArrowUpRight size={16} /></> : <><Plus size={17} />{writeLabels[page] ?? '등록'}</>}
      </button>
    </div>
    {(needsSchool || help[page]) && <p className="hm-help">{needsSchool ? '출강 학원을 먼저 등록해 주세요.' : help[page]}</p>}
    <div className="hm-filters">
      <label><Search size={17} /><input type="search" aria-label={sections[page] + ' 검색'} placeholder={page === 'schedule' ? '지역·학원 검색' : board ? '제목·반 검색' : '제목·내용 검색'}
        value={query} onChange={e => setQuery(e.target.value)} /></label>
      <HomepageSelect label={board ? '공개 대상 및 상태' : post ? '게시 상태' : '초안 표시 상태'} value={filter}
        align="end" onChange={v => setFilter(v as Filter)} options={[
          {value:'all', label:board ? '전체' : '전체 상태'},
          {value:'visible', label:post ? '게시 중' : '표시 중'},
          ...(post ? [{value:'draft', label:'임시저장'}] : []),
          ...(board ? [{value:'web', label:'홈페이지'}, {value:'course', label:'내 수업'}] : []),
          {value:'hidden', label:post ? '숨김' : '미표시'},
          ...(page === 'review' ? [{value:'pending', label:'승인 대기'}] : []),
        ]}/>
    </div>
    {!list.length && <div className="hm-empty">
      <FileText size={24} />
      {entries.length ? <><p>일치하는 항목이 없습니다.</p>
        <button onClick={() => { setQuery(''); setFilter('all') }}>검색 조건 초기화</button></> : <p>등록한 항목이 없습니다.</p>}
    </div>}
    {list.map(b => {
      const needsApproval = page === 'review' && b.fields?.approved !== 'yes'
      const status = visibility(b, shown)
      const draftOnly = post && b.pending && !b.visible
      const canToggle = needsApproval ? b.pending && b.visible : !draftOnly
      const toggleTitle = post ? (b.visible ? '게시 중단' : '다시 게시') : (b.visible ? '초안에서 숨기기' : '초안에 표시하기')
      return <div className="hm-record" key={b.id}>
        <button className="hm-body" onClick={() => edit(b)}>
          {images[b.image] && (
            // eslint-disable-next-line @next/next/no-img-element -- local and private image previews
            <img src={images[b.image]} alt="" data-image={b.image} />
          )}
          <span>
            <b>{b.fields?.pin === 'yes' && <Pin size={14} aria-label="상단 고정" />}{itemTitle(b)}
              {b.fields?.file && <Paperclip size={14} aria-label="파일 첨부" />}
            </b>
            {(board || (post && b.pending)) && <small className="hm-target">{postSummary(b, classes)}</small>}
            <small>{summary(rows, b)}</small>
          </span>
        </button>
        <div className="hm-tools">
          {canToggle && <button className="hm-toggle" aria-pressed={b.visible} title={toggleTitle}
            aria-label={itemTitle(b) + (post ? ' ' + status : ' 초안에 표시')} onClick={() => toggle(b)}>
            {b.visible ? <Eye size={16} /> : <EyeOff size={16} />}{status}
          </button>}
          {needsApproval
            ? <button className="hm-review" onClick={() => edit(b)}>승인 검토</button>
            : <button onClick={() => edit(b)}><PenLine size={15} />{draftOnly ? '이어서 작성' : '수정'}</button>}
          <button aria-label={itemTitle(b) + ' 삭제'} title="삭제" className="hm-remove" onClick={() => remove(b)}><Trash2 size={16} /></button>
        </div>
      </div>
    })}
  </>
}
