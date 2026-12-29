import {Input as FieldInput} from '@/components/ui/input'
import { ActionControl } from '@/components/ui/interaction'
import { HomepageSelect } from '../homepage-select'
import { useState } from 'react'
import {
  ArrowUpRight, Archive, Film, ChevronRight, Eye, EyeOff, FileText,
  House, LayoutDashboard, MessageSquareText, Megaphone, Paperclip, PenLine, Pin,
  Plus, Search, Trash2,
} from 'lucide-react'
import { category, koreanDate, publicItems, sections, type Item, type Section } from './catalog'
import { audienceLabel, audienceOf, isBoard, isPost, type ClassOption } from './audience'
import type { Document, Images } from './model'

export type Listing = Section | 'video' | 'posts'
export type Page = Listing | 'live' | 'home' | 'questions' | 'settings'
export type Filter = 'all' | 'visible' | 'hidden' | 'pending' | 'draft' | 'course' | 'public' | 'locked' | 'private'
type Go = (page: Page, filter?: Filter) => void

const groups: { name: string; short?: string; icon: typeof House; pages: Page[] }[] = [
  { name: '운영 현황', short: '현황', icon: LayoutDashboard, pages: ['home'] },
  { name:'수강생 전용', short:'수강생 전용', icon:Megaphone, pages:['notice','video','resource','posts'] },
  { name:'Q&A 관리', short:'Q&A', icon:MessageSquareText, pages:['questions'] },
  { name:'운영 홈페이지', short:'홈페이지', icon:House, pages:['live'] },
  { name:'기존 자료 보관함', short:'보관함', icon:Archive, pages:['banner','profile','info','schedule','academy','course','book','review','faq','settings'] },
]
const labels={...sections,video:'복습 영상',posts:'전체 게시글',settings:'기본 설정'}
export const isVideo=(b:Item)=>b.section==='resource'&&b.fields?.video==='yes'
export function exposure(b:Item){
  return audienceOf(b).web?'public':b.fields?.listing==='locked'?'locked':'private'
}
export const exposureNames={public:'전체 공개',locked:'수강생 전용',private:'홈페이지 비노출'}
function Scope({item,classes}:{item:Item;classes?:ClassOption[]}){
  const a=audienceOf(item)
  const scope=a.course==='off'?'내 수업 미게시':(a.course==='all'?'전체 재원생':
    a.classIds.map(id=>classes?.find(c=>c.id===id)?.name??'반 확인 필요').join(', ')||'반 미선택')+
    (a.parents?' · 학생 및 학부모':' · 학생만')
  return <small className="hm-scope"><em data-level={exposure(item)}>{exposureNames[exposure(item)]}</em>{scope}</small>
}

export function ManagementNav({ page, pending, go,boardOnly=false }: { boardOnly?:boolean; page: Page; pending?: number; go: Go }) {
  const group = groups.find(g => g.pages.includes(page))
  return <nav aria-label="홈페이지 관리 메뉴">
    <div className="hm-tabs" data-board-only={boardOnly}>{groups.filter(g=>(!boardOnly||!g.pages.includes('settings'))&&(!g.pages.includes('questions')||(!boardOnly&&pending!==undefined))).map(({ name, short, icon: Icon, pages }) =>
      <ActionControl key={name} aria-label={pages[0] === 'questions' && pending ? name + ' 미답변 ' + pending + '건' : name}
        aria-pressed={pages.includes(page)} onClick={() => go(pages[0])}>
        <Icon size={17} aria-hidden />
        {short ? <><span className="hm-long">{name}</span><span className="hm-short">{short}</span></> : name}
        {pages[0] === 'questions' && !!pending && <span className="hm-badge">{pending}</span>}
      </ActionControl>)}
    </div>
    {group && group.pages.length > 1 && <div className="hm-subtabs">
      {group.pages.map(key => <ActionControl key={key} aria-pressed={page === key} onClick={() => go(key)}>
        {labels[key as Listing|'settings']}
      </ActionControl>)}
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
  add: (key: Section | 'video') => void
}

export function Dashboard({ doc, go, edit, add, classes, posted }: CollectionProps & { posted?:Item[] }) {
  const rows: Item[] = doc.blocks
  const active = (posted??rows).filter(b=>isBoard(b)&&b.visible&&!b.pending)
  const recent = rows.filter(isBoard).reverse().sort((a,b)=>(b.fields?.date||'').localeCompare(a.fields?.date||''))
  const stats = [
    {name:'전체 게시글',value:recent.length,filter:'all'},
    {name:'전체 공개',value:active.filter(b=>exposure(b)==='public').length,filter:'public'},
    {name:'수강생 전용',value:active.filter(b=>exposure(b)==='locked').length,filter:'locked'},
    {name:'임시저장',value:recent.filter(b=>b.pending).length,filter:'draft'},
  ] as const
  return <>
    <div className="hm-head hm-heading">
      <h2>운영 현황</h2>
      <div className="hm-tools">
        <ActionControl onClick={() => add('video')}><Film size={16} />영상 등록</ActionControl>
        <ActionControl onClick={() => add('resource')}><Plus size={16} />자료 등록</ActionControl>
        <ActionControl onClick={() => add('notice')}><PenLine size={16} />공지 작성</ActionControl>
      </div>
    </div>
    <div className="hm-stats">{stats.map(({ name, value, filter }) =>
      <ActionControl key={name} onClick={() => go('posts', filter)}>
        <span>{name}<ChevronRight size={15} /></span>
        <strong data-active={filter === 'draft' && value > 0}>{value}</strong>
      </ActionControl>)}
    </div>
    <section className="hm-recent" aria-label="최근 등록 게시글">
      <div className="hm-head">
        <h3><FileText size={17}/>최근 등록 게시글</h3>
        <ActionControl className="hm-link" onClick={()=>go('posts','all')}>전체 보기<ChevronRight size={15}/></ActionControl>
      </div>
      {recent.slice(0, 8).map(b => <ActionControl key={b.id} className="hm-brief" onClick={()=>edit(b)}>
        <span>
          <b>{b.fields?.pin === 'yes' && <Pin size={14} aria-label="상단 고정" />}{category(b)==='notice'?'공지':isVideo(b)?'복습 영상':'자료'} · {itemTitle(b)}</b>
          {b.pending||!b.visible?<small className="hm-target">{!b.visible && !b.pending && '숨김 · '}{postSummary(b, classes)}</small>:<Scope item={b} classes={classes}/>}
          <small>{[b.fields?.category,b.fields?.date].filter(Boolean).join(' · ')}</small>
        </span>
        <ChevronRight size={16}/>
      </ActionControl>)}
      {!recent.length&&<p className="hm-start">아직 등록된 게시글이 없습니다.</p>}
    </section>
  </>
}

const writeLabels: Partial<Record<Section, string>> = {
  notice: '공지 작성', resource: '자료 등록', review: '후기 작성', faq: '질문 작성',
}

const help: Partial<Record<Section, string>> = {
  banner: '게시 기간이 겹치면 최신 배너가 우선합니다.',
}

export function Records({ doc, page, initialFilter, images, go, edit, add, toggle, remove, classes, posted }: CollectionProps & {
  page: Listing; posted?:Item[]; initialFilter: Filter; images: Images
  toggle: (item: Item) => void; remove: (item: Item) => void
}) {
  const [filter, setFilter] = useState(initialFilter)
  const [query, setQuery] = useState('')
  const rows: Item[] = doc.blocks
  const shown = new Set(publicItems(doc).map(b => b.id))
  const board = page === 'notice' || page === 'resource' || page==='video' || page==='posts'
  const post = board || page === 'review' || page === 'faq'
  const live=new Map(posted?.map(p=>[p.id,p]))
  const entries = rows.filter(b => page==='posts'?isBoard(b):page==='video'?isVideo(b):category(b)===page&&!isVideo(b))
  const term = query.trim().toLowerCase()
  const list = entries.filter(b => {
    const needsApproval = page === 'review' && b.fields?.approved !== 'yes'
    if (filter === 'pending' && !needsApproval) return false
    if (filter === 'draft' && !b.pending) return false
    const active = post ? b.visible && (!needsApproval || b.pending) : shown.has(b.id)
    if (filter === 'visible' && !active) return false
    if (filter === 'hidden' && (active || needsApproval || (post && b.pending))) return false
    const original=b.pending?live.get(b.id):b
    if (filter === 'course' && (!original?.visible || audienceOf(original).course === 'off')) return false
    if ((filter==='public'||filter==='locked'||filter==='private')&&(!original?.visible||exposure(original)!==filter))return false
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
      <h2>{labels[page]} <small aria-live="polite" aria-atomic="true">
        {(term || filter !== 'all') && list.length + '건 / 전체 '}{entries.length}건
      </small></h2>
      {page!=='posts'&&<ActionControl className="primary" onClick={() => needsSchool ? go('academy') : add(page)}>
        {needsSchool ? <>학원 관리<ArrowUpRight size={16} /></> : <><Plus size={17} />{page==='video'?'영상 등록':writeLabels[page] ?? '등록'}</>}
      </ActionControl>}
    </div>
    {page!=='posts'&&page!=='video'&&(needsSchool || help[page]) && <p className="hm-help">{needsSchool ? '출강 학원을 먼저 등록해 주세요.' : help[page]}</p>}
    <div className="hm-filters">
      <label><Search size={17} /><FieldInput type="search" aria-label={labels[page] + ' 검색'} placeholder={page === 'schedule' ? '지역·학원 검색' : board ? '제목·반 검색' : '제목·내용 검색'}
        value={query} onChange={e => setQuery(e.target.value)} /></label>
      <HomepageSelect label={board ? '공개 대상 및 상태' : post ? '게시 상태' : '초안 표시 상태'} value={filter}
        align="end" onChange={v => setFilter(v as Filter)} options={[
          {value:'all', label:board ? '전체' : '전체 상태'},
          {value:'visible', label:post ? '게시 중' : '표시 중'},
          ...(post ? [{value:'draft', label:'임시저장'}] : []),
          ...(board ? [{value:'public',label:'전체 공개'},{value:'locked',label:'수강생 전용'},{value:'private',label:'홈페이지 비노출'},{value:'course', label:'내 수업'}] : []),
          {value:'hidden', label:post ? '숨김' : '미표시'},
          ...(page === 'review' ? [{value:'pending', label:'승인 대기'}] : []),
        ]}/>
    </div>
    {!list.length && <div className="hm-empty">
      <FileText size={24} />
      {entries.length ? <><p>일치하는 항목이 없습니다.</p>
        <ActionControl onClick={() => { setQuery(''); setFilter('all') }}>검색 조건 초기화</ActionControl></> : <p>등록한 항목이 없습니다.</p>}
    </div>}
    {list.map(b => {
      const needsApproval = page === 'review' && b.fields?.approved !== 'yes'
      const status = visibility(b, shown)
      const draftOnly = post && b.pending && !b.visible
      const canToggle = needsApproval ? b.pending && b.visible : !draftOnly
      const toggleTitle = post ? (b.visible ? '게시 중단' : '다시 게시') : (b.visible ? '초안에서 숨기기' : '초안에 표시하기')
      return <div className="hm-record" key={b.id}>
        <ActionControl className="hm-body" onClick={() => edit(b)}>
          {images[b.image] && (
            // eslint-disable-next-line @next/next/no-img-element -- local and private image previews
            <img src={images[b.image]} alt="" data-image={b.image} />
          )}
          <span>
            <b>{b.fields?.pin === 'yes' && <Pin size={14} aria-label="상단 고정" />}{itemTitle(b)}
              {b.fields?.file && <Paperclip size={14} aria-label="파일 첨부" />}
            </b>
            {b.pending && <small className="hm-target">{postSummary(b, classes)}</small>}
            {board&&b.pending&&live.has(b.id)&&<small>게시 중인 원본 · {live.get(b.id)?.title}</small>}
            {board&&(!b.pending||live.has(b.id))&&<Scope item={b.pending?live.get(b.id)!:b} classes={classes}/>}
            <small>{summary(rows, b)}</small>
          </span>
        </ActionControl>
        <div className="hm-tools">
          {canToggle && <ActionControl className="hm-toggle" aria-pressed={b.visible} title={toggleTitle}
            aria-label={itemTitle(b) + (post ? ' ' + status : ' 초안에 표시')} onClick={() => toggle(b)}>
            {b.visible ? <Eye size={16} /> : <EyeOff size={16} />}{status}
          </ActionControl>}
          {needsApproval
            ? <ActionControl className="hm-review" onClick={() => edit(b)}>승인 검토</ActionControl>
            : <ActionControl onClick={() => edit(b)}><PenLine size={15} />{draftOnly ? '이어서 작성' : '수정'}</ActionControl>}
          <ActionControl aria-label={itemTitle(b) + ' 삭제'} title="삭제" className="hm-remove" onClick={() => remove(b)}><Trash2 size={16} /></ActionControl>
        </div>
      </div>
    })}
  </>
}
