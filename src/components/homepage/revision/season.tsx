/* eslint-disable @next/next/no-html-link-for-pages -- Cloudflare Pages serves these standalone routes. */
import { seasonDocument, seasonFeed } from './season-feed'
import { GreetingPage, BooksPage } from './revision-editorial'
import { boardEntries, boardKind, boards, openingTimes, regions, routes, weekdays as days } from './routes'
import { SeasonBoard, type WebsiteBoard } from './season-board'
import { useEffect, useRef, useState, type TouchEvent } from 'react'
import { ArrowUp, ArrowUpRight, ChevronDown, ChevronLeft, ChevronRight, Menu, Phone, X } from 'lucide-react'
import { program, seasons } from './season-content.json'

const groups = [
  { label: '출제자의 시선', links: [['f(x) 독해',routes.method],['커리큘럼',routes.curriculum],['콘텐츠',routes.books],['학습 관리',routes.care]] },
  { label: '수업 안내', links: [['수강 문의',routes.consult],['출강 학원',routes.academies],['수강 후기',routes.reviews]] },
  { label: '수강생 전용', links: boardEntries.map(([,board])=>[board.title,board.path]) },
]
const pageTitles: Record<string,string> = {
  [routes.greeting]:'인사말 · 약력',[routes.method]:'f(x) 독해',[routes.curriculum]:'커리큘럼',
  [routes.books]:'콘텐츠',[routes.care]:'학습 관리',[routes.consult]:'수강 문의',[routes.academies]:'출강 학원',[routes.reviews]:'수강 후기',
}
function PageBand({path,title}:{path:string;title:string}) {
  const group=groups.find(item=>item.links.some(([,href])=>href===path))
  const tabs=useRef<HTMLElement>(null)
  useEffect(()=>{
    const nav=tabs.current
    const active=nav?.querySelector<HTMLElement>('[aria-current="page"]')
    if(nav&&active&&nav.scrollWidth>nav.clientWidth) {
      nav.scrollLeft+=(active.getBoundingClientRect().left-nav.getBoundingClientRect().left)-(nav.clientWidth-active.offsetWidth)/2
    }
  },[path])
  if(!group)return <div className="pageBand"><h1>{title}</h1></div>
  return <div className="pageBand groupedBand">
    <h1 className="pageHeading" tabIndex={-1}>{title}</h1>
    <div className="groupTitle">{group.label}</div>
    <nav ref={tabs} className="siblingTabs" aria-label={group.label}>
      {group.links.map(([label,href])=><a key={href} href={href} aria-current={href===path?'page':undefined}>{label}</a>)}
    </nav>
  </div>
}

function NextPage({path}:{path:string}) {
  const group=groups.find(item=>item.links.some(([,href])=>href===path))
  if(!group&&path!==routes.greeting)return null
  const next=path===routes.greeting?groups[0].links[0]:
    group?.links[group.links.findIndex(([,href])=>href===path)+1]
  const [label,href]=next??['수강 문의',routes.consult]
  return <div className="wrap nextPage"><a href={href}>다음 <span aria-hidden="true">→</span> {label}</a></div>
}

const places = [
  [regions[0],'미래탐구 마포','02-3273-1144','서울 마포구 백범로 123(염리동) 5층'],
  [regions[1],'미래탐구 목동','02-2061-8500','서울 양천구 신목로2길 68, 2층(오목빌딩)'],
  [regions[2],'학림학원 성북','02-929-6833','서울 성북구 아리랑로 36, 3·4층'],
]
const screens = [['app-dashboard','학습 현황'],['app-vocab','단어장'],['app-wrong-note-vocab','어휘 오답노트'],['app-wrong-note-reading','독해 오답노트']]
const path = (name:string) => '/teacher/season/'+name+'.webp'
function Photo({name,alt=''}:{name:string;alt?:string}) {
  // eslint-disable-next-line @next/next/no-img-element -- Pre-sized local WebP assets, including the transparent brochure portrait.
  return <img src={name.startsWith('data:image/')?name:path(name)} alt={alt} fetchPriority={name==='profile'?'high':undefined} srcSet={name==='profile'?path('profile-small')+' 480w, '+path('profile')+' 1033w':undefined} sizes={name==='profile'?'(max-width: 620px) 68vw, 42vw':undefined} loading={name==='profile'||name.startsWith('cover-')?'eager':'lazy'} />
}
function call(number:string) {return <a href={'tel:'+number.replaceAll('-','')}>{number}</a>}
function Heading({label,title,primary=false}:{label:string;title:string;primary?:boolean}) {
  const Title=primary?"h1":"h2"
  return <><small>{label}</small><Title className="section-heading">{title}</Title></>
}
export function SeasonSite({pathname, search = '', boardData, boardShell = false}: {pathname: string; search?: string; boardData?: WebsiteBoard; boardShell?: boolean}) {
  const params = new URLSearchParams(search)
  const board = boardKind(pathname)
  const currentMenu = pathname
  const home = pathname === '/'
  const {notices,reviews,banner}=seasonFeed(seasonDocument)
  const latest=notices[0]
  const touch=useRef<[number,number]|null>(null)
  function swipe(index:number,count:number,change:(n:number)=>void){
    return {
      onTouchStart(e:TouchEvent){touch.current=[e.touches[0].clientX,e.touches[0].clientY]},
      onTouchEnd(e:TouchEvent){
        if(!touch.current||!count)return
        const dx=e.changedTouches[0].clientX-touch.current[0]
        const dy=e.changedTouches[0].clientY-touch.current[1]
        touch.current=null
        if(Math.abs(dx)>48&&Math.abs(dx)>Math.abs(dy)*1.5)change((index+count+(dx<0?1:-1))%count)
      }
    }
  }
  const [menu,setMenu] = useState(-1)
  const [mobile,setMobile] = useState(false)
  const menuButton=useRef<HTMLButtonElement>(null)
  const selectedMenuButton=useRef<HTMLElement>(null)
  const [reviewLimit,setReviewLimit] = useState(8)
  const [screen,setScreen] = useState(0)
  const gallery=useRef<HTMLDivElement>(null)
  const [requestedScreen,showScreen]=useState(0)
  useEffect(()=>{
    if(screen===requestedScreen)return
    const images=gallery.current?.querySelectorAll('img')
    if(!images)return
    let cancelled=false
    const visible=window.matchMedia('(max-width:620px)').matches
      ? [images[requestedScreen]] : [images[requestedScreen],images[(requestedScreen+1)%screens.length]]
    Promise.all(visible.map(image=>image.decode().catch(()=>undefined))).then(()=>{
      if(cancelled)return
      if(visible.every(image=>image.complete&&image.naturalWidth>0))setScreen(requestedScreen)
      else showScreen(screen)
    })
    return ()=>{cancelled=true}
  },[requestedScreen,screen])
  function close(restoreFocus=false){
    if(restoreFocus) (mobile?menuButton.current:selectedMenuButton.current)?.focus()
    setMenu(-1)
    setMobile(false)
  }
  function slider(index:number,change:(n:number)=>void,label:string,count=4){
    return <div className="turn"><button aria-label={'이전 '+label} onClick={()=>change((index+count-1)%count)}><ChevronLeft/></button>
      <span>{String(index+1).padStart(2,'0')}　/　{String(count).padStart(2,'0')}</span><button aria-label={'다음 '+label} onClick={()=>change((index+1)%count)}><ChevronRight/></button></div>
  }
  return <div className="jhe" id="top" onKeyDown={e=>{if(e.key==='Escape'&&(mobile||menu>=0))close(true)}}>
    <header><div className="wrap">
      <a className="logo" href="/" onClick={()=>close()}>추지혜 영어<i>.</i></a>
      <nav className={mobile?'expanded':''} aria-label="주 메뉴">
        <a href="/greeting" aria-current={pathname==='/greeting'?'page':undefined}>인사말 · 약력</a>
        {groups.map(({label,links},i)=><div className="navGroup" key={label} data-open={menu===i} onMouseLeave={()=>{if(!mobile)setMenu(-1)}}>
          <a className="desktopGroup" href={links[0][1]} aria-expanded={menu===i} onFocus={e=>{selectedMenuButton.current=e.currentTarget;setMenu(i)}} onMouseEnter={()=>setMenu(i)}>{label}<ChevronDown size={15}/></a>
          <button className="mobileGroup" aria-expanded={i===menu} onClick={e=>{selectedMenuButton.current=e.currentTarget;setMenu(menu===i?-1:i)}}>{label}<ChevronDown size={15}/></button>
          <div className="sub" hidden={menu!==i}>{links.map(([name,href])=><a key={name} href={href} aria-current={currentMenu===href?'page':undefined}>{name}</a>)}</div>
        </div>)}
        <a className="mobileContact" href="/consult">수강 문의</a>
      </nav>
      <a className="contact" href="/consult">수강 문의 <ArrowUpRight size={17}/></a>
      <button ref={menuButton} className="hamb" aria-expanded={mobile} aria-label={mobile?'메뉴 닫기':'메뉴 열기'} onClick={()=>{setMobile(!mobile);setMenu(-1)}}>{mobile?<X/>:<Menu/>}</button>
    </div></header>
    {mobile&&<button className="shade" aria-label="메뉴 닫기" onClick={()=>close()}/>}
    {boardShell?<main className="boardPage" aria-busy="true">{board&&<PageBand path={boards[board].path} title={boards[board].title}/>}</main>:board?<SeasonBoard kind={board} params={params} notices={notices} data={boardData} band={<PageBand path={boards[board].path} title={boards[board].title}/>}/>:<main>
    {pageTitles[pathname]&&<PageBand path={pathname} title={pageTitles[pathname]}/>}
    {home&&<><div className="hero wrap">
      <div className="headline"><p>{banner?.text}</p>
        <h1><span>수능 영어</span><em>출제자의 시선</em></h1>
        <a href="/greeting">인사말 · 약력 <ArrowUpRight size={18}/></a>
        <div className="heroSignature">출제자의 시선, 추지혜</div></div>
      <div className="portrait">
        {/* eslint-disable-next-line @next/next/no-img-element -- Pages uses a supplied web-sized portrait. */}
        <img src="/revision/hero_photo_web.jpg" width={1067} height={1600} alt="흰 수트를 입은 추지혜 선생님" fetchPriority="high"/>
      </div>
    </div>
    {latest&&<a className="notice" href={boards.notices.path+'?id='+encodeURIComponent(latest.id)}><span className="wrap"><b>{latest.fields?.category||'공지'}</b><strong data-season={latest.id==='season-open'?1:undefined}>{latest.title}</strong><span>{latest.id==='season-open'?'개강 12/26 · 12/27 · 12/29 · 1/1':latest.fields?.date}</span><ArrowUpRight/></span></a>}
    </>}
    {pathname===routes.academies&&<section id="schedule" className="wrap">
      <Heading label="고3 수능 정규반" title="시간표"/>
      <div className="summary">{places.map(([,name],i)=><p key={name}><b>{name}</b>{openingTimes.filter(([loc])=>loc===i).map(([,day,time])=>days[day]+' '+time).join(' / ')}</p>)}</div>
      <div className="gridweek">
        {Array.from(days).map((d,i)=><strong key={i} className={openingTimes.some(s=>s[1]===i)?'on':''}>{d}</strong>)}
        <b>오후</b><b>저녁</b>
        {openingTimes.map(([place,day,time,date])=><div key={place+time+day} className={'area a'+place} style={{gridColumn:day+1,gridRow:time.startsWith('14')?2:3}}>
          <strong>{places[place][1]}</strong><span>{days[day]} {time}</span><span className="openingDate">{date} 개강</span></div>)}
      </div>
      <section className="academyContacts"><h2>수업 · 등록 문의</h2><div className="phones"><div>추지혜 영어 {call('010-2524-6501')}</div>
        <ul>{[places[1],places[0],places[2]].map(([,name,tel])=><li key={name}>{name} {call(tel)}</li>)}</ul></div></section>
    </section>}
    {pathname===routes.curriculum&&<div className="tint"><section className="wrap" id="plan">
      <small>2027 수능 영어</small>
      <ol className="seasonProgress" aria-label="연간 커리큘럼">
        {['1~2월','3~5월','6~8월','9~10월'].map((period,i)=>
          <li key={period} data-season={i+1} aria-current={i===0?'step':undefined}>{period}</li>)}
      </ol>
      {seasons.map(([name,date,theme,goal,...points],i)=><div key={name} data-season={i+1}>
        <details name="curriculum-season"><summary><small>SEASON 0{i+1}</small><h3>{name.split(' · ')[1]}</h3><span>{date}</span><strong>{theme}</strong><ChevronDown/></summary>
          <div className="syllabus"><b>{goal}</b><ul>{points.map(p=><li key={p}>{p}</li>)}<li>{name.split(' · ')[1]} 모의고사 · {i===3?'종합편 · 개별 피드백 리포트':i===0?'독해편·구문편':'대의편·논리편'}</li></ul></div>
        </details>{i<2&&<p className="exam"><b>{i?'7월 기말고사':'4월 중간고사'} 대비</b>연계 교재 내신 대비 · 지문 분석 및 변형 문항 · 자체 제작 모의고사 제공</p>}
      </div>)}
    </section></div>}
    {pathname===routes.greeting&&<GreetingPage/>}
    {pathname===routes.books&&<BooksPage/>}
    {pathname===routes.method&&<div className="methodPage"><section id="method" className="wrap">
      <div className="methodIntro"><Heading label="f(x) 독해" title="출제자의 시선 = 본질 × 실전"/>
      <h4>본질</h4><p>수능 지문 하나에는 하나의 주제가 있습니다.<br/>저자의 의도를 f(x) 한 문장으로 잡고 세 가지 물음에 답하며 읽어갑니다.</p>
      <h4>실전</h4><p>문제가 아니었던 지문을 문제로 만들어 낸 출제자의 의도를 읽습니다.<br/>유형별 출제 의도와 선지 판단 기준을 바탕으로 시간 내에 풀어냅니다.</p></div>
      <div className="reading">
        <div className="steps">
          <div>
            <small>STEP 1 · 본질 · 저자의 의도를 읽는다</small>
            <h4>지문에서 x·a·b를 찾는다</h4>
            <strong>f(x) = ax + b</strong>
            <dl>
              {[
                ['x','소재','무엇에 대한 글인가?'],
                ['a','방향','그래서 x가 어떻다는 것인가?'],
                ['b','핵심 세부','ax가 왜(어떻게) 그렇다는 것인가?'],
              ].map(([key,label,question])=><div key={key}>
                <dt><b>{key}</b>{label} : {question}</dt>
              </div>)}
            </dl>
            <p>지문은 달라도 일관된 방법으로 읽습니다.</p>
          </div>
          <div>
            <small>STEP 2 · 실전 · 문항의 의도를 읽는다</small>
            <h4>선지를 x·a·b로 판단한다</h4>
            <p className="judgementIntro">유형마다 출제자가 묻는 지점이 정해져 있습니다.</p>
            <dl className="judgement">
              <div><dt>정답</dt><dd>x와 a를 모두 담은 선지</dd></div>
              <div><dt>오답</dt><dd>x가 없거나 · a가 다르거나 · b만 남은 선지</dd></div>
            </dl>
            <p>감이 아닌, 일관된 도구와 근거로 정답을 선택합니다.</p>
          </div>
        </div>
      </div>
    </section></div>}
    {pathname===routes.care&&<div><section id="care" className="wrap">
      <Heading label="개인별 약점 분석, 함께 뛰는 페이스메이커" title="관리 프로그램"/>
      <div className="split"><div><div className="apps" ref={gallery} {...swipe(requestedScreen,screens.length,showScreen)}>
        {screens.map(([name,label],i)=><figure key={name} data-position={(i-screen+screens.length)%screens.length}>
          <Photo name={name} alt={label}/><figcaption>{label}</figcaption>
        </figure>)}
      </div>{slider(screen,showScreen,'화면',screens.length)}</div>
      <div>{program.slice(0,3).map(([name,desc],i)=><div className="feature" key={name}><small>0{i+1}</small><div><h4>{name}</h4>{desc}</div></div>)}
      </div></div>
      <div className="weekly-routine"><h3>주간 루틴</h3>
      <ol>{[['수업','단어 암기 테스트 · 미니 독해 테스트 · 수업'],['복습','「출제자의 시선」 해설서 복습\n「출제자의 문장」 구문 학습'],['과제','「낭중지추」 주간 과제\n「출제자의 어휘」 단어장'],['정답 제출','온라인 오답노트 · 유형 분석 · 단어장'],['피드백','약점 유형 확인 · 클리닉 · 1:1 상담']].map(([title,desc],i)=><li key={title}><small>{['DAY 1','DAY 2','DAY 3–7','과제 후','다음 수업'][i]}</small><h4>{title}</h4>{desc}</li>)}</ol></div>
      <table><caption>학생·학부모 소통</caption><tbody>
        {[
          ['상시','카카오톡','영어 학습 질문'],
          ['매주','과제 확인 · 단어·독해 테스트','개인별 학습 현황'],
          ['매월','학생·학부모 성적표','학습 현황 페이지 · 오답노트 · 단어장'],
          ['월 1회','1:1 정기 상담','학생 상담 · 학부모 유선·문자 상담'],
        ].map(([when,what,how])=><tr key={when}><th scope="row">{when}</th><td>{what}</td><td>{how}</td></tr>)}
      </tbody></table>
    </section></div>}
    {pathname===routes.reviews&&<section className="wrap" id="reviews"><small>수강 후기 요약</small>
      <ul className="highlights" aria-label="수강 후기 요약">
        {[['불안정한 2등급','안정적인 1등급'],['출제자의 관점','순서·삽입 확실한 풀이법'],['감으로 풀기','근거 찾기에 큰 도움']].map(([from,to])=>
          <li key={from}><span>{from} <b>→</b></span><strong>{to}</strong></li>)}
      </ul>
      <div className="reviewGrid">{reviews.slice(0,reviewLimit).map(story=><article key={story.id}><h2>{story.title}</h2><p>{story.text}</p><b>{story.fields?.author}</b></article>)}</div>
      {reviewLimit<reviews.length&&<button className="contact" onClick={()=>setReviewLimit(reviewLimit+8)}>더 보기</button>}
    </section>}
    {pathname===routes.consult&&<section id="contact" className="wrap"><small>마포 · 목동 · 성북</small>
      <h2>추지혜 영어</h2>
      <div className="instructorContact">
        <a href="tel:01025246501" aria-label="추지혜 영어 010-2524-6501 전화 걸기">
          <Phone size={18} aria-hidden="true" /> 010-2524-6501
        </a>
        <a className="channelConsult" href="https://pf.kakao.com/_LxcdDX/chat">카카오톡 문의</a>
      </div>
      {places.map(([,name,tel,address])=><div className="place" key={name}><b>{name}</b><span>{address}</span><a href={'tel:'+tel.replaceAll('-','')} aria-label={name+' '+tel+' 전화 걸기'}><span>{tel}</span><Phone className="callMobile" size={18} aria-hidden="true"/></a></div>)}
    </section>}
    </main>}
    <NextPage path={board?boards[board].path:pathname}/>
    <footer><div className="wrap">
      <div className="footerLinks">
        <div className="footerBrand"><strong>추지혜 영어</strong><a className="footCall" href="/consult">수강 문의 <ArrowUpRight size={16}/></a></div>
        <nav className="footerSocial" aria-label="공식 채널">
          <a className="footCall" href="https://www.youtube.com/@chuapex_eng" target="_blank" rel="noopener" aria-label="유튜브 채널(새 창)">유튜브 <ArrowUpRight size={16}/></a>
          <a className="footCall" href="https://www.instagram.com/chuapex_eng/" target="_blank" rel="noopener" aria-label="인스타그램(새 창)">인스타그램 <ArrowUpRight size={16}/></a>
        </nav>
        <a className="footerTop" href="#top" aria-label="맨 위로"><ArrowUp/></a>
      </div>
      <p>상호명 추에이펙스　대표자 추지혜<br/><span>사업자등록번호 749-16-02797</span>　<span>브랜드명 추지혜영어</span></p></div></footer>
  </div>
}
