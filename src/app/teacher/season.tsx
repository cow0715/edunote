'use client'

import { loadDemo, seasonInitial, updates } from './demo-store'
import { seasonFeed } from './season-feed'
import { useSearchParams } from 'next/navigation'
import { SeasonBoard, boardKind, studentLinks } from './season-board'
import { demoAnswers } from '@/components/homepage/studio/demo-types'
import { useEffect, useRef, useState, type TouchEvent } from 'react'
import { ArrowDown, ArrowUp, ArrowUpRight, ChevronDown, ChevronLeft, ChevronRight, Menu, Phone, X } from 'lucide-react'
import { program, seasons } from './season-content.json'
import './season.css'

const groups = [
  ['출제자의 시선', ['인사말·약력', '출제자의 시선이란'], ['teacher', 'method']],
  ['수업안내', ['커리큘럼', '교재', '시간표', '관리 프로그램', '수강후기'], ['plan','books','schedule','care','reviews']],
  ['수강생 전용', ['공지사항','자료실','질문과 답변'], []],
] as const
const places = [
  ['마포','미래탐구 마포','02-3273-1144','서울 마포구 백범로 123(염리동) 5층'],
  ['목동','미래탐구 목동','02-2061-8500','서울 양천구 신목로2길 68, 2층(오목빌딩)'],
  ['성북','학림학원','02-929-6833','서울 성북구 아리랑로 36, 3·4층'],
]
const sessions = [
  [0,2,'18:00–21:30','12월 30일'],[0,7,'14:00–17:30','12월 28일'],
  [1,5,'18:30–22:00','1월 2일'],[1,7,'18:30–22:00','12월 28일'],[2,6,'18:00–21:30','1월 3일'],
] as const
const books = [['cover-s1-reading','추세전환 독해편','강별 핵심 개념과 기출 적용|문항별 체감 난이도 기록'],['cover-s1-syntax','추세전환 구문편','수능 기출 핵심 구문|문항별 체감 난이도 기록'],['cover-vocab','출제자의 어휘 단어장','교재·수능 필수 어휘와 유의어·반의어|매일 학습하고 매주 시험'],['cover-weekly','낭중지추 주간 과제','매주 25문항, 하루 5문항|f(x) 실전 해설']]
const screens = [['app-dashboard','학습 현황'],['app-vocab','단어장'],['app-wrong-note-vocab','어휘 오답노트'],['app-wrong-note-reading','독해 오답노트']]
const days = ' 월화수목금토일'
const path = (name:string) => '/teacher/season/'+name+'.webp'
function Photo({name,alt=''}:{name:string;alt?:string}) {
  // eslint-disable-next-line @next/next/no-img-element -- Pre-sized local WebP assets, including the transparent brochure portrait.
  return <img src={name.startsWith('data:image/')?name:path(name)} alt={alt} fetchPriority={name==='profile'?'high':undefined} srcSet={name==='profile'?path('profile-small')+' 480w, '+path('profile')+' 1033w':undefined} sizes={name==='profile'?'(max-width: 620px) 68vw, 42vw':undefined} loading={name==='profile'||name.startsWith('cover-')?'eager':'lazy'} />
}
function call(number:string) {return <a href={'tel:'+number.replaceAll('-','')}>{number}</a>}
function Heading({label,title}:{label:string;title:string}) {
  return <><small>{label}</small><h2>{title}</h2></>
}
function useSeason(){
  const [data,setData]=useState(seasonInitial)
  useEffect(()=>{
    let current=0
    function refresh(){
      const request=++current
      void loadDemo().then(next=>{ if(request===current) setData(next) }).catch(()=>{})
    }
    const channel=typeof BroadcastChannel==='undefined'?null:new BroadcastChannel(updates)
    channel?.addEventListener('message',refresh)
    window.addEventListener('focus',refresh)
    refresh()
    return ()=>{ current++; channel?.close(); window.removeEventListener('focus',refresh) }
  },[])
  return data
}

export function SeasonSite({liveLinks=false,studentUrl}: {liveLinks?: boolean; studentUrl?: string} = {}){
  const params=useSearchParams()
  const board=boardKind(params.get('board'))
  const data=useSeason()
  const {notices,reviews,banner,profile}=seasonFeed(data.history[0].body)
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
  const letter=profile?.text.split('\n\n')??[]
  const bio=profile?.fields?.career?.split('\n')??[]
  const [menu,setMenu] = useState(-1)
  const [mobile,setMobile] = useState(false)
  const [review,setReview] = useState(0)
  const active=review%Math.max(1,reviews.length)
  const story=reviews[active]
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
  function close(){setMenu(-1);setMobile(false)}
  function slider(index:number,change:(n:number)=>void,label:string,count=4){
    return <div className="turn"><button aria-label={'이전 '+label} onClick={()=>change((index+count-1)%count)}><ChevronLeft/></button>
      <span>{String(index+1).padStart(2,'0')}　/　{String(count).padStart(2,'0')}</span><button aria-label={'다음 '+label} onClick={()=>change((index+1)%count)}><ChevronRight/></button></div>
  }
  return <div className="jhe" id="top" onKeyDown={e=>{if(e.key==='Escape')close()}}>
    <header><div className="wrap">
      <a className="logo" href={board?'/teacher':'#top'} onClick={close}>추지혜 영어<i>.</i></a>
      <nav className={mobile?'expanded':''} aria-label="주 메뉴">
        {groups.map(([label,items,ids],i)=><div key={label}>
          <button aria-expanded={i===menu} onClick={()=>setMenu(menu===i?-1:i)}>{label}<ChevronDown size={15}/></button>
          {menu===i&&<div className="sub">{items.map((item,n)=><a key={item} href={ids[n]?'/teacher#'+ids[n]:studentLinks[n]} onClick={close}>{item}</a>)}</div>}
        </div>)}
      </nav>
      <a className="contact" href="/teacher#contact" onClick={close}>수강 문의 <ArrowUpRight size={17}/></a>
      <button className="hamb" aria-label={mobile?'메뉴 닫기':'메뉴 열기'} onClick={()=>{setMobile(!mobile);setMenu(-1)}}>{mobile?<X/>:<Menu/>}</button>
    </div></header>
    {(menu>=0||mobile)&&<button className="shade" aria-label="메뉴 닫기" onClick={close}/>}
    {board?<SeasonBoard liveLinks={liveLinks} kind={board} params={params} notices={notices} answers={demoAnswers(data.questions)} images={data.images}/>:<main>
    <div className="hero wrap">
      <div className="headline"><p>{banner?.text}</p>
        <h1>{banner?.title.startsWith('출제자의 시선')?<><em>출제자의 시선</em>{banner.title.slice(7)}</>:banner?.title||'추지혜 영어'}</h1>
        <a href="#schedule">시간표 보기 <ArrowDown size={18}/></a></div>
      <div className="portrait">{banner?.image&&<Photo name={data.images[banner.image]||banner.image} alt={banner.alt}/>}</div>
    </div>
    {latest&&<a className="notice" href={studentLinks[0]+'&id='+encodeURIComponent(latest.id)}><span className="wrap"><b>{latest.fields?.category||'공지'}</b><strong>{latest.title}</strong><span>{latest.id==='season-open'?'마포 · 목동 · 성북':latest.fields?.date}</span><ArrowUpRight/></span></a>}
    <section id="schedule" className="wrap">
      <Heading label="고3 수능 정규반" title="시간표"/>
      <p className="lead">시즌1 추세전환　·　주 1회 3시간 30분</p>
      <div className="summary">{places.map(([area,name],i)=><p key={name}><b>{area} · {name}</b>{sessions.filter(([loc])=>loc===i).map(([,day,time])=>days[day]+' '+time).join(' / ')}</p>)}</div>
      <div className="gridweek">
        {Array.from(days).map((d,i)=><strong key={i} className={sessions.some(s=>s[1]===i)?'on':''}>{d}</strong>)}
        <b>오후</b><b>저녁</b>
        {sessions.map(([place,day,time,date])=><div key={place+time+day} className={'area a'+place} style={{gridColumn:day+1,gridRow:time.startsWith('14')?2:3}}>
          <strong>{places[place][0]}<span className="academy">{places[place][1]}</span></strong><span>{days[day]} {time}</span><span>{date} 개강</span></div>)}
      </div><p className="note">개강일은 예시입니다.</p>
      <div className="phones"><div><b>수업 문의</b>추지혜 영어 {call('010-2524-6501')}</div>
        {places.map(([,name,tel],i)=><div key={name}><b>{i===0?'등록 문의':''}</b>{name} {call(tel)}</div>)}</div>
    </section>
    <div className="tint"><section className="wrap" id="plan">
      <Heading label="2027 수능 영어" title="1년 커리큘럼"/>
      {seasons.map(([name,date,theme,goal,...points],i)=><div key={name}>
        <details open={i===0}><summary><small>SEASON 0{i+1}</small><h3>{name.split(' · ')[1]}</h3><span>{date}</span><strong>{theme}</strong><ChevronDown/></summary>
          <div className="syllabus"><b>{goal}</b><ul>{points.map(p=><li key={p}>{p}</li>)}<li>{name.split(' · ')[1]} 모의고사 · {i===3?'종합편 · 개별 피드백 리포트':i===0?'독해편·구문편':'대의편·논리편'}</li></ul></div>
        </details>{i<2&&<p className="exam"><b>{i?'7월 기말고사':'4월 중간고사'} 대비</b>연계 교재 내신 대비 · 지문 분석 및 변형 문항 · 자체 제작 모의고사 제공</p>}
      </div>)}
    </section></div>
    <section id="books" className="wrap"><Heading label="교재" title="매 시즌 함께하는 교재"/>
      <div className="covers">{books.map(([name,title,desc])=><div key={name}><Photo name={name} alt={title}/><h4>{title}</h4><p>{desc.split('|').map(line=><span key={line}>{line}</span>)}</p></div>)}</div>
      <div className="extra"><p><b>「출제자의 시선」 해설서</b>모든 지문을 출제자의 시선으로 푼 해설</p><p><b>「출제자의 문장」 구문 분석</b>교재 문장 끊어 읽기와 구문 해설, 주차별 의도 확인</p></div>
    </section>
    <div className="dark"><section id="method" className="wrap">
      <div className="methodIntro"><Heading label="추지혜 영어의 독해법" title="출제자의 시선 = 본질 × 실전"/>
      <h4>본질</h4><p>글쓴이가 왜 이 문장을 썼는지 읽는 것. 수능 지문 하나에는 주제가 하나입니다. 소재와 글쓴이의 생각을 한 문장 f(x)로 잡고, 나머지 문장은 그것을 이해시키거나 강조하는 역할로 읽습니다.</p>
      <h4>실전</h4><p>출제자가 왜 이 문항을 냈는지 읽는 것. 유형마다 출제자가 묻는 지점이 있고, 선지는 그 지점에서 결정됩니다.</p>
      <h4>감이 아니라 근거</h4><p>정답도 오답도 본문의 문장으로 설명합니다. 맞힌 문제도 근거를 말할 수 있어야 끝난 문제입니다.</p></div>
      <div className="reading">
        <h3><span>예시 문항</span> 2026 6월 평가원 24번 제목 <span>일관된 독해 도구와 선지 판단</span></h3>
        <div className="steps">
          <div>
            <small>STEP 1 · 본질 · 저자의 의도를 읽는다</small>
            <h4>지문에서 x·a·b를 찾는다</h4>
            <strong>f(x) = ax + b</strong>
            <dl>
              {[
                ['x','소재','무엇에 대한 글인가?', '관광 산업'],
                ['a','방향','그래서 x가 어떻다는 것인가?', '개별 사업에서 통합된 활동으로 바뀌었다'],
                ['b','핵심 세부','ax가 왜(어떻게) 그렇다는 것인가?', '여행 기획사가 성장해서, 고객이 여러 서비스를 원해서'],
              ].map(([key,label,question,answer])=><div key={key}>
                <dt><b>{key}</b>{label} : {question}</dt><dd>→ {answer}</dd>
              </div>)}
            </dl>
            <p>지문은 달라도 일관된 방법으로 읽습니다.</p>
          </div>
          <div>
            <small>STEP 2 · 실전 · 문항의 의도를 읽는다</small>
            <h4>선지를 x·a·b로 판단한다</h4>
            <p>24. 다음 글의 제목으로 가장 적절한 것은? <span className="translation">(한글 번역)</span></p>
            <ol>{[
              ['무너지는 관광 자원의 명과 암','오답 ∵ x·a 틀림'],
              ['분리에서 결합으로: 관광 사업의 변화','정답 ∵ x·a 맞음\nx(관광 사업), a(개별 → 통합) 모두 포함'],
              ['관광 산업에서 줄어든 여행 기획사의 역할','오답 ∵ a·b 틀림'],
              ['통합의 실패: 고객의 다양한 요구를 채우지 못하다','오답 ∵ x 없음, a·b 틀림'],
              ['현대 관광에서 서비스 제공자가 마주한 새로운 도전','오답 ∵ a 틀림'],
            ].map(([choice,reason],i)=><li key={choice} className={i===1?'correct':undefined}><b>{'①②③④⑤'[i]} {choice}</b><p>{reason}</p></li>)}</ol>
            <p>감이 아닌, 일관된 도구와 근거로 정답을 선택합니다.</p>
          </div>
        </div>
      </div>
    </section></div>
    {profile&&<section id="teacher" className="wrap"><Heading label="인사말·약력" title={profile.title}/>
      <div className="split"><div><h3>안녕하세요, 추지혜입니다.</h3>{letter.map((p,i)=>{
        const boundary=p.indexOf('. ')
        return <p key={p}>{i===2&&boundary>0?<><strong>{p.slice(0,boundary+1)}</strong>{p.slice(boundary+1)}</>:p}</p>
      })}</div>
      <ul>{bio.map(p=><li key={p}>{p}</li>)}</ul></div>
      <h3 className="routine">주간 루틴</h3>
      <ol>{[['수업','단어 암기 테스트 · 미니 독해 테스트 · 수업'],['복습','「출제자의 시선」 해설서 복습\n「출제자의 문장」 구문 학습'],['과제','「낭중지추」 주간 과제\n「출제자의 어휘」 단어장'],['정답 제출','온라인 오답노트 · 유형 분석 · 단어장'],['피드백','약점 유형 확인 · 클리닉 · 1:1 상담']].map(([title,desc],i)=><li key={title}><small>{['DAY 1','DAY 2','DAY 3–7','과제 후','다음 수업'][i]}</small><h4>{title}</h4>{desc}</li>)}</ol><p className="finish">지문은 달라도 일관된 방법으로 읽습니다.</p>
    </section>}
    <div className="tint"><section id="care" className="wrap">
      <Heading label="개인별 약점 분석, 함께 뛰는 페이스메이커" title="관리 프로그램"/>
      <div className="split"><div><div className="apps" ref={gallery} {...swipe(requestedScreen,screens.length,showScreen)}>
        {screens.map(([name,label],i)=><figure key={name} data-position={(i-screen+screens.length)%screens.length}>
          <Photo name={name} alt={label}/><figcaption>{label}</figcaption>
        </figure>)}
      </div>{slider(screen,showScreen,'화면',screens.length)}</div>
      <div>{program.map(([name,desc],i)=><div className="feature" key={name}><small>0{i+1}</small><div><h4>{name}</h4>{desc}</div></div>)}
      <div className="reports"><Photo name="feedback-report-1"/><Photo name="feedback-report-2"/><b>개인별 피드백 리포트</b></div></div></div>
      <table><caption>학생·학부모 소통</caption><tbody>
        {[
          ['상시','카카오톡','영어 학습 질문'],
          ['매주','과제 확인 · 단어·독해 테스트','개인별 학습 현황'],
          ['매월','학생·학부모 성적표','학습 현황 페이지 · 오답노트 · 단어장'],
          ['월 1회','1:1 정기 상담','학생 상담 · 학부모 유선·문자 상담'],
        ].map(([when,what,how])=><tr key={when}><th scope="row">{when}</th><td>{what}</td><td>{how}</td></tr>)}
      </tbody></table>
    </section></div>
    {story&&<section className="wrap" id="reviews"><Heading label="수강후기" title="수강생이 전하는 이야기"/>
      <ul className="highlights" aria-label="수강후기 요약">
        {[['불안정한 2등급','안정적인 1등급'],['출제자의 관점','순서·삽입 확실한 풀이법'],['감으로 풀기','근거 찾기에 큰 도움']].map(([from,to])=>
          <li key={from}><span>{from}</span><b>→</b><strong>{to}</strong></li>)}
      </ul>
      <article aria-live="polite" {...swipe(active,reviews.length,setReview)}><h3>{story.title}</h3><p>{story.text}</p>
        {story.image&&data.images[story.image]&&<Photo name={data.images[story.image]} alt={story.alt||story.title}/>}
        <b>{story.fields?.author}</b></article>
      {reviews.length>1&&slider(active,setReview,'후기',reviews.length)}
    </section>}
    <section id="contact" className="wrap"><Heading label="마포 · 목동 · 성북" title="수업 및 등록 문의"/>
      {studentUrl&&<p><a href={studentUrl}>내 수업 <ArrowUpRight size={16}/></a></p>}
      <h3><Phone size={23}/> 추지혜 영어　{call('010-2524-6501')}</h3>
      {places.map(([,name,tel,address])=><div className="place" key={name}><b>{name}</b><span>{address}</span>{call(tel)}</div>)}
    </section>
    </main>}
    <footer><div className="wrap"><a href="#top" aria-label="맨 위로"><ArrowUp/></a><strong>추지혜 영어</strong><a className="footCall" href="/teacher#contact">수강 문의 <ArrowUpRight size={16}/></a><p>상호명 추에이펙스　대표자 추지혜<br/><span>사업자등록번호 749-16-02797</span>　<span>브랜드명 추지혜영어</span></p></div></footer>
  </div>
}
