import { useEffect, useRef, useState, type ReactNode, type TouchEvent } from 'react'
import { CalendarDays, ChevronLeft, ChevronRight, Download, LoaderCircle, RotateCw, Pin, ArrowRight, ArrowUp, ArrowUpRight, ChevronDown, ChevronUp, Menu, X, Search, PenLine, MessageSquareText, Megaphone } from 'lucide-react'
import { category, publicItems, type Item, type Section } from './catalog'
import { safeLink, youtubeId, type Document, type Images } from './model'
import { postFiles } from './post-media'
import { Rich } from './rich'

export type AskStatus = 'ready' | 'paused' | 'offline'
export type Answer = {id:string;title:string;body:string;category:string;answer:string}
const shortDate=(date:string)=>date.replace(/^\d{4}-(\d{2})-(\d{2})$/,(_,m,d)=>Number(m)+'월 '+Number(d)+'일')
const bookKeys=['book-syntax','book-reading','book-final']
const app='https://edunote-psi.vercel.app'
const phone=(s:string)=>s.replace(/[^0-9]/g,'')
function NumberLink({value}:{value:string}){
  return /^0[0-9 -]{8,15}$/.test(value)?<a href={'tel:'+phone(value)}>{value}</a>:<span>{value}</span>
}
function KakaoChat({href}:{href:string}){
  return <a className="kakao-consult" href={href} target="_blank" rel="noopener noreferrer"
    aria-label="카카오톡 상담" title="카카오톡 상담"/>
}
function Out({url,children}:{url?:string;children:string}){
  const href=safeLink(url||'')
  return href?<a className="ext" target="_blank" rel="noopener noreferrer" href={href}>{children} <ArrowUpRight size={15} aria-hidden/></a>:null
}
function name(b:Item){return b.title||b.alt||b.text.slice(0,28)}

function useSwipe(index:number,count:number,select:(i:number)=>void){
  const start=useRef<{x:number;y:number}|null>(null)
  return {
    onTouchStart(e:TouchEvent){
      const point=e.touches[0]
      start.current=e.touches.length===1?{x:point.clientX,y:point.clientY}:null
    },
    onTouchCancel(){start.current=null},
    onTouchEnd(e:TouchEvent){
      const from=start.current
      start.current=null
      if(!from||e.touches.length||count<2)return
      const dx=e.changedTouches[0].clientX-from.x
      const dy=e.changedTouches[0].clientY-from.y
      if(Math.abs(dx)>Math.max(48,Math.abs(dy)*1.5))
        select((index+(dx<0?1:-1)+count)%count)
    }
  }
}

function Pager({index,count,label,select}:{index:number;count:number;label:string;select:(i:number)=>void}){
  if(count<2)return null
  return <div className="pager">
    <button aria-label={'이전 '+label} onClick={()=>select((index+count-1)%count)}><ChevronLeft size={18}/></button>
    <span>{index+1} / {count}</span>
    <button aria-label={'다음 '+label} onClick={()=>select((index+1)%count)}><ChevronRight size={18}/></button>
  </div>
}

type DownloadFile = (file:string,title:string)=>Promise<void>

function Attachment({item,download,children}:{item:Item;download?:DownloadFile;children?:ReactNode}){
  const [state,setState]=useState<'idle'|'busy'|'error'>('idle')
  const {file,filename=''}=item.fields||{}
  const busy=state==='busy'
  const label=busy?'다운로드 중':state==='error'?'다시 다운로드':'다운로드'
  const Icon=busy?LoaderCircle:state==='error'?RotateCw:Download
  async function start(){
    if(!download||busy)return
    setState('busy')
    try {
      await download(file,filename)
      setState('idle')
    } catch {setState('error')}
  }
  return <>
    <button className={children?'post-line file-line':'download'} id={children?'post-'+item.id:undefined}
      disabled={!download||busy} aria-busy={busy}
      aria-label={name(item)+' '+label} title={label} onClick={start}>
      {children}<Icon size={20} aria-hidden/>
    </button>
    {state==='error'&&<p role="alert">파일을 열 수 없습니다. 페이지를 새로고침해 주세요.</p>}
  </>
}

export function Site({doc,images,failed,answers=[],download,qaError=false,loading=false,askBase=app,courseReady=false,example=false,askStatus='ready'}:{
  doc:Document; images:Images; failed:boolean; answers?:Answer[]
  download?:DownloadFile; askStatus?:AskStatus
  qaError?:boolean; loading?:boolean; askBase?:string; courseReady?:boolean; example?:boolean
}){
  const [menu,setMenu]=useState(false)
  const [preferredArea,setArea]=useState('')
  const [headline,setHeadline]=useState(0)
  const [review,setReview]=useState(0)
  const [showAll,setShowAll]=useState<string[]>([])
  const [current,setCurrent]=useState('')
  const [search,setSearch]=useState('')
  const [searchOpen,setSearchOpen]=useState(false)
  const searching=searchOpen||search.length>0
  const searchField=useRef<HTMLInputElement>(null)
  const searchToggle=useRef<HTMLButtonElement>(null)
  useEffect(()=>{
    if(searchOpen)searchField.current?.focus()
  },[searchOpen])
  function closeSearch(){
    setSearch('')
    setSearchOpen(false)
    searchToggle.current?.focus()
  }
  const [filter,setFilter]=useState('전체')
  const [zoom,setZoom]=useState('')
  const [modal,setModal]=useState('')
  const [board,setBoard]=useState('board')
  const [dock,setDock]=useState(false)
  const track=useRef<HTMLDivElement>(null)
  const [step,setStep]=useState(0)
  const dialog=useRef<HTMLDialogElement>(null)
  const items=publicItems(doc)
  const get=(key:Section)=>items.filter(b=>category(b)===key)
  const banners=get('banner')
  const banner=banners.at(-1)
  const academies=get('academy')
  const schedules=get('schedule')
  const school=(b:Item)=>academies.find(a=>a.id===b.fields?.academy)
  const region=(b:Item)=>school(b)?.fields?.area||''
  const areas=Array.from(new Set(schedules.map(region).filter(Boolean)))
  const area=areas.includes(preferredArea)?preferredArea:''
  const inArea=(a:Item)=>!!area&&a.fields?.area===area
  const contacts=area?[...academies.filter(inArea),...academies.filter(a=>!inArea(a))]:academies
  const courses=get('course')
  const books=get('book')
  const profiles=[...get('profile'),...get('info')]
  const reviews=get('review')
  const faq=get('faq')
  const featured=reviews[review]||reviews[0]
  const reviewSwipe=useSwipe(reviews.indexOf(featured),reviews.length,setReview)
  const matchingBook=(course:Item)=>books.find(b=>course.fields?.book && b.title===course.fields.book)
  const channel=safeLink(doc.channel,true)
  const questions=answers.filter(q=>(filter==='전체'||q.category===filter)&&[q.title,q.body,q.answer].join(' ').toLowerCase().includes(search.trim().toLowerCase()))
  const hasTime=schedules.length>0
  const hasProgram=courses.length+books.length>0
  const links=[
    ...(hasTime?[['time','시간표']]:[]),
    ...(hasProgram?[['program','커리큘럼']]:[]),
    ...(profiles.length?[['profile','선생님 소개']]:[]),
    ...(reviews.length?[['reviews','수강후기']]:[]),
    ['board','공지사항'], ['resources','자료실'], ['questions','질문과 답변'],
  ]
  const menuToggle=useRef<HTMLButtonElement>(null)
  useEffect(()=>{
    // Pages mounts after the public document arrives. Restore shared section links.
    if(menuToggle.current?.ownerDocument!==document)return
    function syncBoard(){
      const hash=window.location.hash.slice(1)
      if(hash==='board'||hash==='resources')setBoard(hash)
    }
    const id=window.location.hash.slice(1)
    if(id)document.getElementById(id)?.scrollIntoView()
    syncBoard()
    window.addEventListener('hashchange',syncBoard)
    return ()=>window.removeEventListener('hashchange',syncBoard)
  },[])
  useEffect(()=>{
    const root=menuToggle.current?.closest('.chu')
    const view=root?.ownerDocument.defaultView
    if(!root || !view?.IntersectionObserver)return
    const observer=new view.IntersectionObserver(entries=>{
      for(const entry of entries){
        if(!entry.isIntersecting||!entry.boundingClientRect.height)continue
        // On wide screens both columns enter together. Keep the last chosen heading active.
        const id=entry.target.id
        setCurrent(view.innerWidth>1120&&(id==='board'||id==='resources')?board:id)
      }
    },{rootMargin:'-16% 0px -64% 0px'})
    root.querySelectorAll('main section[id]').forEach(el=>observer.observe(el))
    // Use the preview's own viewport. Hide the shortcuts by both sets of primary actions.
    const intro=root.querySelector('#intro')!
    const contact=root.querySelector('#contact')!
    const actions=new view.IntersectionObserver(()=>{
      setDock(intro.getBoundingClientRect().bottom<=0&&contact.getBoundingClientRect().top>=view.innerHeight)
    })
    actions.observe(intro)
    actions.observe(contact)
    return ()=>{observer.disconnect();actions.disconnect()}
  },[doc,board])
  function closeMenu(){
    setMenu(false)
    menuToggle.current?.focus({preventScroll:true})
  }
  function switchBoard(id:string){
    setBoard(id)
    setCurrent(id)
    const view=menuToggle.current?.ownerDocument.defaultView
    // Reflect a tab change even if the visitor scrolled here from a different section.
    if(view===window && view.location.hash!=='#'+id){
      view.history.replaceState(view.history.state,'','#'+id)
    }
  }
  function open(kind:string,id=''){
    setZoom(id);setModal(kind)
    if(dialog.current){dialog.current.scrollTop=0;dialog.current.showModal()}
  }
  function picture(id:string,alt:string){
    if(!id)return null
    if(!images[id])return <div key={id} className="missing">{failed?'사진을 불러오지 못했습니다.':'사진 불러오는 중…'}</div>
    return <button key={id} className={'photo'+(bookKeys.includes(id)?' crop '+id:'')} aria-label={alt+' 확대'} onClick={()=>open(alt,id)}>
      {/* eslint-disable-next-line @next/next/no-img-element -- Cloudflare static build and private object URLs */}
      <img src={images[id]==='/collection.webp' && bookKeys.includes(id)?'/collection-small.webp':images[id]}
        fetchPriority={banner?.image===id?'high':'auto'} decoding="async" alt={alt} width={id==='lesson'?1536:undefined} height={id==='lesson'?1024:undefined} loading={banner?.image===id?'eager':'lazy'}/></button>
  }
  function body(b:Item,paired=false,inlineFile=true){
    const f=b.fields||{}
    if(!b.extraFiles?.length&&!b.extraLinks?.length&&!b.text.trim()&&!b.image&&!b.photos?.length&&!safeLink(b.link||'')&&
      !f.career&&(paired||!f.book)&&!(inlineFile&&f.file))return null
    const video=b.kind==='video' && youtubeId(b.link)
    return <div className="prose">
      {b.text&&<p><Rich body={b}/></p>}
      {f.career&&<p>{f.career}</p>}
      {!paired&&f.book&&<p>사용 교재　{f.book}</p>}
      {picture(b.image,b.alt||name(b))}
      {!!b.photos?.length&&<div className="album">{b.photos.map(p=>picture(p.image,p.alt))}</div>}
      {video?<iframe title={name(b)} referrerPolicy="strict-origin-when-cross-origin" loading="lazy" allowFullScreen src={'https://www.youtube-nocookie.com/embed/'+video}/>:<Out url={b.link}>{category(b)==='book'?'교재 보기':'자세히 보기'}</Out>}
      {b.extraLinks?.map((url,i)=><Out key={i} url={url}>{'링크 '+(i+2)}</Out>)}
      {!!b.extraFiles?.length && postFiles(b).map((file,i)=>
        <Attachment key={file.file} item={{...b,id:b.id+'-file-'+i,title:file.filename,fields:file}} download={download}>
          {file.filename || '첨부파일 '+(i+1)}
        </Attachment>)}
      {inlineFile&&!b.extraFiles?.length&&f.file&&<Attachment item={b} download={download}/>}
    </div>
  }

  const notices=get('notice').sort((a,b)=>Number(b.fields?.pin==='yes')-Number(a.fields?.pin==='yes') || (b.fields?.date||'').localeCompare(a.fields?.date||''))
  const noticeSwipe=useSwipe(notices[headline]?headline:0,notices.length,setHeadline)
  const bulletin=notices[headline]||notices[0]
  const resources=get('resource').sort((a,b)=>Number(b.fields?.pin==='yes')-Number(a.fields?.pin==='yes') || (b.fields?.date||'').localeCompare(a.fields?.date||''))
  function more(id:string,count:number){
    if(count<=4||id==='자주 묻는 질문')return null
    const all=showAll.includes(id)
    return <button className="more" aria-expanded={all} onClick={()=>setShowAll(all?showAll.filter(k=>k!==id):[...showAll,id])}>
      {all?'접기':id+' 전체 보기 ('+count+')'} <ChevronDown size={17} aria-hidden/>
    </button>
  }
  function list(rows:Item[],empty:string,label:string){
    if(!rows.length)return <p className="empty">{empty}</p>
    return <>{rows.slice(0,label==='자주 묻는 질문'||showAll.includes(label)?undefined:4).map(b=>{
      const file=!b.extraFiles?.length&&b.fields?.file
      const content=body(b,false,false)
      const title=<>
        {b.fields?.pin==='yes'?<em>{category(b)==='resource'?<Pin size={16} role="img" aria-label="고정"/>:'필독'}</em>:b.fields?.category&&<em>{b.fields.category}</em>}
        <b>{name(b)}</b>
        {b.fields?.date&&<time>{b.fields.date.replaceAll('-','.')}</time>}
      </>
      if(!content)return <div key={b.id} className="post"><div className="entry">
        {file?<Attachment item={b} download={download}>{title}</Attachment>:
          <div className="post-line" id={'post-'+b.id} tabIndex={-1}>{title}</div>}
      </div></div>
      return <div key={b.id} className={file?'post attached':'post'}>
        <details className="entry" id={'post-'+b.id}>
          <summary>{title}<ChevronDown aria-hidden size={18}/></summary>
          {content}
        </details>
        {file&&<Attachment item={b} download={download}/>}
      </div>
    })}{more(label,rows.length)}</>
  }
  function jumpToNotice(){
    switchBoard('board')
    if(headline>3&&!showAll.includes('공지'))setShowAll([...showAll,'공지'])
    const root=menuToggle.current?.ownerDocument
    requestAnimationFrame(()=>{
      const post=root?.getElementById('post-'+bulletin.id)
      if(post){
        if(post.matches('details'))post.setAttribute('open','')
        const room=(root?.defaultView?.innerHeight??0)-160
        post.scrollIntoView({block:post.offsetHeight>room?'start':'center'})
        const target=post.querySelector('summary')??post
        target.focus({preventScroll:true})
      }
    })
  }
  function bookPanel(book:Item){
    return <article key={book.id} className="book">
      {picture(book.image,book.alt||name(book))}
      <div><h3>{name(book)}</h3>{book.fields?.period&&<span>{book.fields.period}</span>}
        {body({...book,image:''})}
      </div>
    </article>
  }
  const heroTitle=banner?.title||doc.brand
  const split=heroTitle.indexOf('\n')
  const caption=banner?.text.split('※').slice(1).join('※').trim()
  return <div className="chu" id="home">
    <header onKeyDown={e=>{if(menu&&e.key==='Escape')closeMenu()}}>
      <div className="wrap">
        <a className="logo" href="#home" onClick={()=>setMenu(false)}>
          <svg aria-hidden width="31" height="30" viewBox="0 0 32 30" fill="currentColor">
            <path d="M1 5 14 10V29L1 24Z"/><path d="M17 13 30 8V24L17 29Z" opacity=".75"/>
            <path d="m9 4 7 6L30 1" fill="none" stroke="currentColor" strokeWidth="3.3"/>
          </svg>{doc.brand}
        </a>
        <nav id="chu-nav" className={menu?'open':''} aria-label="주요 메뉴">
          {links.map(([id,title])=><a key={id} aria-current={current===id?'location':undefined} onClick={()=>{
            setMenu(false)
            if(id==='board'||id==='resources'){setBoard(id);setCurrent(id)}
          }} href={'#'+id}>{title}</a>)}
          <a className="header-contact" href="#contact" onClick={()=>setMenu(false)}>수강 문의</a>
        </nav>
        <button ref={menuToggle} className="menu" aria-expanded={menu} aria-controls="chu-nav"
          onClick={e=>{
            if(!menu&&e.detail===0){
              const nav=e.currentTarget.ownerDocument.getElementById('chu-nav')
              requestAnimationFrame(()=>nav?.querySelector('a')?.focus())
            }
            setMenu(!menu)
          }} aria-label={menu?'메뉴 닫기':'메뉴 열기'}>
          {menu?<X/>:<Menu/>}
        </button>
      </div>
    </header>
    {menu&&<button className="menu-shade" aria-label="메뉴 바깥 닫기" onClick={closeMenu} onKeyDown={e=>{if(e.key==='Escape')closeMenu()}}/>}
    <main onFocus={()=>{if(menu)setMenu(false)}}>
      <section id="intro" className={'hero'+(!banner?.image?' plain':banner.image==='portrait'?' portrait':'')}>
        <div className="wrap">
          <div className="intro"><small>수능 영어 전문 강사</small>
            <h1 className={heroTitle.length>16?'long':''}>
              {split<0?heroTitle:<>{heroTitle.slice(0,split)}<br/><span>{heroTitle.slice(split+1)}
                <svg aria-hidden viewBox="0 0 350 28" preserveAspectRatio="none">
                  <path d="M3 19 Q126 -6 344 7 L348 18 Q143 7 4 27Z" fill="#ffda58" />
                  <path d="M22 16 Q190 -1 321 9" stroke="#ffda58" strokeWidth="6" fill="none"/>
                </svg>
              </span></>}
            </h1>
            {banner?.text&&<p><Rich body={banner} value={banner.text.split('※')[0].trim()}/></p>}
            <div className="links">
              <a className="cta" href={hasTime?'#time':'#contact'}>{hasTime&&<CalendarDays size={18} aria-hidden/>}{hasTime?'지역별 시간표':'수강 문의'}</a>
              {hasTime&&<a className="ask-link" href="#contact">수강 문의 <ArrowRight size={18} aria-hidden/></a>}
              <Out url={banner?.link}>모집 안내</Out>
            </div>
          </div>
          {banner?.image&&<figure>{picture(banner.image,banner.alt||heroTitle)}
            {(caption||example)&&<figcaption>{caption||'예시 사진'}</figcaption>}</figure>}
        </div>
      </section>
      {bulletin&&<div className="headline">
        <div className="wrap">
          <button {...noticeSwipe} onClick={jumpToNotice}>
            <strong><Megaphone aria-hidden size={19}/> 공지사항</strong>
            <span aria-live="polite" key={bulletin.id}>{name(bulletin)}</span>
            <time>{bulletin.fields?.date?.replaceAll('-','.')}</time>
          </button>
          <Pager index={notices.indexOf(bulletin)} count={notices.length} label="공지" select={setHeadline}/>
        </div>
      </div>}
      {banners.length>1&&<div className="wrap">{list(banners.slice(0,-1).reverse().filter(b=>b.id!=='cover'),'','강의 소식')}</div>}
      {hasTime&&<section id="time" className="unit wrap">
        <div className="section-heading">
          <h2>지역별 시간표</h2>
          {areas.length>0&&<div className="tabs" role="group" aria-label="수강 지역">{['',...areas].map(a=><button key={a} aria-pressed={area===a} onClick={()=>setArea(a)}>{a||'전체'}</button>)}</div>}
        </div>
        {academies.map(a=>{
          const classes=schedules.filter(b=>school(b)===a)
          if(!classes.length||(area&&area!==a.fields?.area))return null
          return <div className="campus" key={a.id}>
            <div className="place"><h3>{a.fields?.area}</h3><span>{name(a)}</span></div>
            <div>{classes.map(b=>{
              const f=b.fields||{}
              return <details className="class" key={b.id}>
                <summary>
                  <b>{f.day}{/^[월화수목금토일]$/.test(f.day)?'요일':''}　{f.time}</b>
                  <span>{b.title}</span>
                  <time>{f.start&&shortDate(f.start)+' 개강'}</time>
                  <em className={f.status?.includes('대기')?'wait':f.status?.includes('마감')?'soon':''}>{f.status}</em>
                  <ChevronDown size={18} aria-hidden/>
                </summary>
                <div className="detail">{body(b)}
                  <strong>{name(a)}</strong>　{a.fields?.address}
                  <div className="links"><NumberLink value={a.fields?.phone||''}/><Out url={a.fields?.map}>지도</Out><Out url={a.link}>학원 안내</Out>
                    {channel&&<KakaoChat href={channel}/>}
                  </div>
                </div>
              </details>
            })}</div>
          </div>
        })}
        {!area&&schedules.filter(s=>!s.fields?.academy).map(s=><div key={s.id}>{s.title && !['지역별 출강 안내','출강 시간표'].includes(s.title)&&<h3>{s.title}</h3>}{body(s)}</div>)}
        {academies.length>0&&<a className="jump" href="#contact">{area&&area+' '}학원 위치와 연락처 <ArrowRight size={16} aria-hidden/></a>}
      </section>}
      {hasProgram&&<section id="program" className="tint"><div className="unit wrap">
        <div className="course-heading">
          <h2>커리큘럼과 교재</h2>
          <Pager index={Math.min(step,courses.length-1)} count={courses.length} label="단계" select={i=>{
            const rail=track.current
            const slide=rail?.children[i]
            if(rail&&slide)rail.scrollTo({left:rail.scrollLeft+slide.getBoundingClientRect().left-rail.getBoundingClientRect().left})
          }}/>
        </div>
        {!!courses.length&&<div ref={track} className="seasons" onScroll={e=>{
          const rail=e.currentTarget
          const left=rail.getBoundingClientRect().left
          let nearest=0
          let distance=Infinity
          Array.from(rail.children).forEach((node,i)=>{
            const delta=Math.abs(node.getBoundingClientRect().left-left)
            if(delta<distance){nearest=i;distance=delta}
          })
          setStep(nearest)
        }}>{courses.map((b,i)=>{
          const book=matchingBook(b)
          return <article key={b.id}>
            <div className="season-tag"><span>STEP {String(i+1).padStart(2,'0')}</span>{b.fields?.period}</div>
            <h3>{name(b)}</h3>
            {body(b,!!book)}
            {book&&bookPanel(book)}
          </article>
        })}</div>}
        {books.filter(book=>!courses.some(c=>matchingBook(c)===book)).map(bookPanel)}
      </div></section>}
      <section className="wrap syntax-example" id="lesson" aria-labelledby="lesson-title">
        <div><small>수능 영어 · 학습 예시</small><h2 id="lesson-title">긴 문장에서 주어와 동사 찾기</h2></div>
        <div>
          <p lang="en">The <strong>choices</strong> that a reader makes while reading <strong>shape</strong> the meaning of a story.</p>
          <p>독자가 글을 읽으며 내리는 선택이 이야기의 의미를 결정한다.</p>
          <p>먼저 ‘누가 무엇을 하는지’ 두 번 나눠 봅시다. 선택을 하는 사람은 독자입니다. 그래서 관계절 안에서는 단수 주어 a reader에 맞춰 makes를 씁니다.</p>
          <p>그럼 이야기의 의미를 결정하는 건 뭘까요? 독자가 내리는 선택들입니다. 문장의 뼈대는 The choices shape the meaning of a story. 주어가 복수인 choices라서 동사는 shape입니다.</p>
        </div>
      </section>
      {!!profiles.length&&<section id="profile" className="unit wrap">
        {profiles[0].image&&picture(profiles[0].image,profiles[0].alt||name(profiles[0]))}
        <div>
          {profiles.map((b,i)=><article key={b.id}>
            {i?<h3>{name(b)}</h3>:<h2>{name(b)}</h2>}
            {body(i?b:{...b,image:''})}
          </article>)}
          <article>
            <h3>수업이 끝난 뒤에도 이어지는 학습 관리</h3>
            <p>매주 모의고사와 단어시험을 보고, 학생마다 자주 틀리는 문제를 분석합니다. 학부모님께는 학습 리포트로 수업 진도와 시험 결과를 전합니다.</p>
          </article>
        </div>
      </section>}
      {featured&&<section id="reviews"><div className="unit wrap">
        <div><h2>수강후기</h2>
          <Pager index={reviews.indexOf(featured)} count={reviews.length} select={setReview} label="후기"/>
        </div>
        <article aria-live="polite" {...reviewSwipe}>
            <h3 key={featured.id}>{featured.title}</h3>{body(featured)}<span>{featured.fields?.author}</span>
        </article>
      </div></section>}
      <div className="unit wrap boards">
        <div className="board-tabs" role="group" aria-label="게시판">
          <button aria-pressed={board==='board'} aria-controls="board" onClick={()=>switchBoard('board')}>공지사항</button>
          <button aria-pressed={board==='resources'} aria-controls="resources" onClick={()=>switchBoard('resources')}>자료실</button>
        </div>
        <section id="board" data-active={board==='board'} aria-label="공지사항"><h2>공지사항</h2>{list(notices,'등록된 공지가 없습니다.','공지')}</section>
        <section id="resources" data-active={board==='resources'} aria-label="자료실"><h2>자료실</h2>{list(resources,'등록된 자료가 없습니다.','자료')}</section>
      </div>
      <section id="questions" className="unit wrap">
        <div className="section-heading">
          <h2>질문과 답변</h2>
          {askStatus!=='offline'&&
            <div className="qa-actions">
              <a className="outline" href={askBase+'/ask?view=mine'}><MessageSquareText size={17} aria-hidden/> 내 질문</a>
              {askStatus==='ready'?<a className="cta" href={askBase+'/ask?view=write'}><PenLine size={17} aria-hidden/> 질문하기</a>:
                <span className="qa-pending">지금은 새 질문을 받지 않습니다.</span>}
            </div>}
        </div>
        <div className="qa-toolbar" data-search={searching}>
          <div className="tabs">{['전체','수업','교재','학습','기타'].map(k=><button aria-pressed={filter===k} key={k} onClick={()=>setFilter(k)}>{k}</button>)}</div>
          <button className="search-toggle" ref={searchToggle} aria-controls="question-search"
            aria-label={searching?'검색 닫기':'검색 열기'} aria-expanded={searching}
            onClick={()=>searching?closeSearch():setSearchOpen(true)}>
            {searching?<ChevronUp size={22} aria-hidden/>:<Search size={20} aria-hidden/>}
          </button>
          <label className="search" id="question-search"><Search size={18} aria-hidden/>
            <input ref={searchField} type="search" placeholder="질문·답변 검색" aria-label="질문·답변 검색"
              value={search} onChange={e=>setSearch(e.target.value)} onKeyDown={e=>{
                if(e.key==='Escape'&&searchToggle.current?.offsetWidth)closeSearch()
              }}/>
          </label>
        </div>
        {!questions.length&&<p className="empty" role="status">
          {loading?'답변 불러오는 중…':qaError?'답변을 불러오지 못했습니다.':answers.length?'검색 결과가 없습니다.':'아직 답변이 없습니다.'}
          {!loading&&!qaError&&(search||filter!=='전체')&&<button onClick={()=>{setSearch('');setFilter('전체')}}>전체 보기</button>}
        </p>}
        {questions.slice(0,showAll.includes('질문')?undefined:4).map(q=><details className="entry" key={q.id}>
          <summary><em>{q.category}</em><b>{q.title}</b><ChevronDown size={19} aria-hidden/></summary>
          <div className="qa-body">
            <div role="group" aria-label="질문"><b aria-hidden>Q</b><p>{q.body}</p></div>
            <div role="group" aria-label="답변"><b aria-hidden>A</b><p>{q.answer}</p></div>
          </div>
        </details>)}
        {more('질문',questions.length)}
      </section>
      {!!faq.length&&<section id="faq" className="unit wrap"><h2>자주 묻는 질문</h2><div>{list(faq,'','자주 묻는 질문')}</div></section>}
      <section id="contact" className="contact"><div className="wrap">
        <div className="section-heading"><h2>수강 문의</h2>
          {channel?<KakaoChat href={channel}/>:
            !academies.length&&!doc.phones&&<p>카카오톡 상담 준비 중</p>}
        </div>
        {contacts.map(a=><div className={inArea(a)?'line selected':'line'} key={a.id}><strong>{a.fields?.area} · {a.title}</strong><p>{a.fields?.address}</p><div className="links"><NumberLink value={a.fields?.phone||''}/><Out url={a.fields?.map}>지도</Out><Out url={a.link}>학원 안내</Out></div>{(a.text||a.image)&&body({...a,link:''})}</div>)}
        {doc.phones&&<p>{doc.phones}</p>}
      </div></section>
    </main>
    {dock&&!menu&&<div className="quick-contact">
      <div className="wrap">
        {hasTime&&<a href="#time" aria-label="시간표 바로가기"><CalendarDays size={18} aria-hidden/>시간표</a>}
        <a className="cta" href="#contact" aria-label={(area?area+' ':'')+'수강 문의 바로가기'}>
          {area&&area+' '}수강 문의 <ArrowRight size={18} aria-hidden/>
        </a>
      </div>
    </div>}
    <footer className="wrap"><b>© {doc.brand}</b>
      {courseReady?<a className="course-link" href={app+'/course'}>내 수업 <ArrowUpRight aria-hidden size={15}/></a>
        :<button type="button" className="course-link" aria-haspopup="dialog" onClick={()=>open('내 수업')}>내 수업</button>}
      <button onClick={()=>open('이용약관')}>이용약관</button>
      <button className="privacy-link" onClick={()=>open('개인정보 처리방침')}>개인정보 처리방침</button>
      <a className="to-top" href="#home" aria-label="맨 위로" title="맨 위로"><ArrowUp size={21} aria-hidden/></a>
      <div className="operator" id="business" role="group" aria-label="사업자 정보">
        <dl>
          <div><dt>상호명</dt><dd>추에이펙스</dd></div>
          <div><dt>대표자</dt><dd>추지혜</dd></div>
          <div><dt>사업자등록번호</dt><dd>749-16-02797</dd></div>
          <div><dt>브랜드명</dt><dd>추지혜영어</dd></div>
        </dl>
        <a href="#lesson">수능 영어 구문 해설 <ArrowRight size={15} aria-hidden/></a>
      </div>
    </footer>
    <dialog ref={dialog} aria-label={modal}>
      <div className="dialog-head">
        {!zoom&&modal&&<h2>{modal}</h2>}
        <button className="close" aria-label="닫기" onClick={()=>dialog.current?.close()}><X size={23} aria-hidden/></button>
      </div>
      {zoom?(
        // eslint-disable-next-line @next/next/no-img-element -- full-size image
        <img src={images[zoom]} alt={modal} className={bookKeys.includes(zoom)?'zoom-book '+zoom:undefined}/>
      ):modal&&<article className="policy">
        {modal==='내 수업'?<p>수강생 전용 학습 공간을 준비하고 있습니다. 오픈 일정은 공지사항에서 안내할게요.</p>:modal==='이용약관'?<>
          <h3>수업 안내와 등록</h3>
          <p>{doc.brand} 홈페이지에서 강좌와 시간표를 확인하고 자료를 내려받을 수 있습니다. 등록·결제·환불은 수강할 학원에 문의해 주세요.</p>
          <h3>자료 이용</h3>
          <p>자료는 개인 학습에 사용해 주세요. 교재와 파일의 저작권은 각 권리자에게 있습니다. 배포나 상업적 이용은 자료에 표시된 조건과 관련 법령을 따릅니다.</p>
          <h3>질문과 답변</h3>
          <p>질문에는 이름과 연락처, 다른 사람의 사진을 올리지 마세요. 개인정보가 담긴 글이나 광고, 타인의 권리를 침해하는 게시물은 공개를 제한할 수 있습니다.</p>
          <p>본인이 공개에 동의하고 선생님이 승인한 글만 홈페이지에 올라옵니다. 내 질문에서 공개를 철회하거나 삭제할 수 있습니다.</p>
          <a className="ext" href="#contact" onClick={()=>dialog.current?.close()}>출강 학원 연락처</a>
        </>:<>
          <h3>홈페이지 방문</h3>
          <p>페이지와 자료를 제공하는 과정에서 Cloudflare, Supabase와 EduNote 서버에 IP 주소 등 접속 정보가 전달됩니다. 카카오톡 상담, 지도 등 외부 서비스로 이동하면 해당 서비스의 처리방침이 적용됩니다.</p>
          <h3>질문과 답변</h3>
          <p>작성자 확인에 카카오 계정에서 변환한 식별값과 최대 24시간 유지되는 쿠키를 사용합니다. 답변을 위해 질문 분류, 제목, 내용과 선택한 사진을 보관합니다.</p>
          <p><strong>질문은 기본 비공개입니다.</strong> 작성자가 동의하고 선생님이 승인한 경우에만 제목과 본문, 답변을 공개합니다. 사진은 공개하지 않습니다.</p>
          <h3>보관과 삭제</h3>
          <p>글과 답변은 질문 등록 후 1년까지 보관합니다. 사진은 첫 답변 후 30일과 질문 등록 후 90일 중 이른 날까지 보관합니다. 내 질문에서 공개 동의를 철회하거나 삭제를 요청할 수 있습니다.</p>
          {askStatus!=='offline'&&<a className="ext" href={askBase+'/ask/privacy'}>개인정보 처리 안내와 문의처</a>}
        </>}
      </article>}
    </dialog>
  </div>
}
