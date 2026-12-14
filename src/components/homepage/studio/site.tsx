import { useRef, useState } from 'react'
import { category, publicItems, type Item, type Section } from './catalog'
import { safeLink, youtubeId, type Document, type Images } from './model'
import { Rich } from './rich'

export type Answer = {id:string;title:string;body:string;category:string;answer:string}
const app='https://edunote-psi.vercel.app'
const phone=(s:string)=>s.replace(/[^0-9]/g,'')
function NumberLink({value}:{value:string}){
  return /^0[0-9 -]{8,15}$/.test(value)?<a href={'tel:'+phone(value)}>{value}</a>:<span>{value}</span>
}
function Out({url,children}:{url?:string;children:string}){
  const href=safeLink(url||'')
  return href?<a className="ext" target="_blank" rel="noopener noreferrer" href={href}>{children} ↗</a>:null
}
function name(b:Item){return b.title||b.alt||b.text.slice(0,28)}

export function Site({doc,images,failed,answers=[],download,qaError=false}:{
  doc:Document;images:Images;failed:boolean;answers?:Answer[];download?:(file:string,title:string)=>Promise<void>;qaError?:boolean
}){
  const [menu,setMenu]=useState(false)
  const [area,setArea]=useState('')
  const [course,setCourse]=useState('')
  const [search,setSearch]=useState('')
  const [filter,setFilter]=useState('전체')
  const [board,setBoard]=useState<Section>('notice')
  const [zoom,setZoom]=useState('')
  const [modal,setModal]=useState('')
  const [error,setError]=useState('')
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
  const courses=get('course')
  const books=get('book')
  const profiles=[...get('profile'),...get('info')]
  const selected=courses.find(b=>b.id===course)||courses[0]
  const channel=safeLink(doc.channel,true)
  const questions=answers.filter(q=>(filter==='전체'||q.category===filter)&&[q.title,q.body,q.answer].join(' ').toLowerCase().includes(search.trim().toLowerCase()))
  const hasTime=schedules.length+academies.length>0
  const hasProgram=courses.length+books.length>0
  const links=[...(hasTime?[['time','시간표']]:[]),...(hasProgram?[['program','커리큘럼·교재']]:[]),...(profiles.length?[['profile','선생님 소개']]:[]),['board','공지·자료실'],['questions','Q&A'],...(get('review').length?[['reviews','수강후기']]:[])]
  function open(kind:string,id=''){
    setZoom(id);setModal(kind);dialog.current?.showModal()
  }
  function picture(id:string,alt:string){
    if(!id)return null
    if(!images[id])return <div key={id} className="missing">{failed?'사진을 불러오지 못했습니다.':'사진 불러오는 중…'}</div>
    return <button key={id} className="photo" aria-label={alt+' 확대'} onClick={()=>open(alt,id)}>
      {/* eslint-disable-next-line @next/next/no-img-element -- Cloudflare static build and private object URLs */}
      <img src={images[id]} alt={alt}/></button>
  }
  function body(b:Item){
    const f=b.fields||{}
    const video=b.kind==='video' && youtubeId(b.link)
    return <div className="prose">
      {b.text&&<p><Rich body={b}/></p>}
      {f.career&&<p>{f.career}</p>}
      {f.book&&<p>사용 교재　{f.book}</p>}
      {picture(b.image,b.alt||name(b))}
      {!!b.photos?.length&&<div className="album">{b.photos.map(p=>picture(p.image,p.alt))}</div>}
      {video?<iframe title={name(b)} referrerPolicy="strict-origin-when-cross-origin" loading="lazy" allowFullScreen src={'https://www.youtube-nocookie.com/embed/'+video}/>:<Out url={b.link}>{category(b)==='book'?'교재 보기':'자세히 보기'}</Out>}
      {f.file&&download&&<button className="ext" onClick={()=>{setError('');download(f.file,f.filename).catch(()=>setError('자료를 내려받지 못했습니다. 다시 시도해 주세요.'))}}>↓ {f.filename||'자료 다운로드'}</button>}
    </div>
  }
  const scheduleList=schedules.filter(b=>b.fields?.academy)
  const records=get(board).sort((a,b)=>Number(b.fields?.pin==='yes')-Number(a.fields?.pin==='yes') || (b.fields?.date||'').localeCompare(a.fields?.date||''))
  const heroTitle=banner?.title||doc.brand
  return <div className="chu" id="home">
    <header><div className="wrap">
      <a className="logo" href="#home" onClick={()=>setMenu(false)}><i>J.</i> {doc.brand}</a>
      <nav className={menu?'open':''} aria-label="주요 메뉴">{links.map(([id,title])=><a key={id} onClick={()=>setMenu(false)} href={'#'+id}>{title}</a>)}</nav>
      <a className="ask" href="#contact" onClick={()=>setMenu(false)}>수강 문의 ↗</a>
      <button className="menu" aria-expanded={menu} onClick={()=>setMenu(!menu)} aria-label="메뉴">{menu?'닫기':'☰'}</button>
    </div></header>
    <main>
      <section className={'hero'+(banner?.image?'':' plain')}>
        <div className="wrap">
          <div className="intro"><small>수능 영어　 /　 현장 강의</small>
            <h1 className={heroTitle.length>4 && heroTitle!=='추지혜의\n수능 영어'?'long':''}>{heroTitle==='추지혜의\n수능 영어'?'추지혜':heroTitle}</h1><i>English.</i>
            {banner?.text&&<p><Rich body={banner} value={banner.text.split('※')[0].trim()}/></p>}
            <div className="links">{hasTime&&<a href="#time" className="cta">지역별 시간표 보기　↓</a>}
              {hasProgram&&<a href="#program">연간 과정 보기</a>}<Out url={banner?.link}>모집 안내</Out></div>
          </div>
          {banner?.image&&<figure>{picture(banner.image,banner.alt||heroTitle)}
            {banner.text.includes('※')&&<figcaption>※ {banner.text.split('※').slice(1).join('※')}</figcaption>}</figure>}
        </div>
      </section>
      {banners.length>1&&<div className="wrap">{banners.slice(0,-1).reverse().filter(b=>b.id!=='cover').map(b=><details key={b.id}><summary>{name(b)}</summary>{body(b)}</details>)}</div>}
      {hasTime&&<section id="time" className="unit wrap"><small>Schedule</small><h2>지역별 수업 시간표</h2>
        {areas.length>0&&<div className="tabs">{['',...areas].map(a=><button key={a} aria-pressed={area===a} onClick={()=>setArea(a)}>{a||'전체'}</button>)}</div>}
        {scheduleList.filter(s=>!area||area===region(s)).map(b=>{
          const a=school(b),f=b.fields||{}
          return <div className="line" key={b.id}>
            <div><strong>{region(b)} · {a?.title}</strong><p>{b.title}</p></div>
            <div><b>{f.day}　{f.time}</b><p>{f.start&&f.start+' 개강'}　{f.status}</p></div>
            <div className="links"><NumberLink value={a?.fields?.phone||''}/><Out url={b.link||a?.link}>학원 안내</Out></div>
            {(b.text||b.image)&&<div className="full">{body({...b,link:''})}</div>}
          </div>
        })}
        {schedules.filter(s=>!s.fields?.academy).map(s=><div key={s.id}>{s.title && !['지역별 출강 안내','출강 시간표'].includes(s.title)&&<h3>{s.title}</h3>}{body(s)}</div>)}
        {academies.length>0&&<a className="ext" href="#contact">학원 위치와 연락처 ↓</a>}
      </section>}
      {hasProgram&&<section id="program" className="unit wrap"><small>Curriculum &amp; books</small><h2>커리큘럼과 교재</h2>
        {!!courses.length&&<div className="terms">{courses.map(b=><button key={b.id} aria-pressed={b===selected} onClick={()=>setCourse(b.id)}><span>{b.fields?.period}</span>{name(b)}</button>)}</div>}
        {selected&&body(selected)}
        <div className={books.length>1?'shelf':''}>{books.map(b=><article key={b.id}>{b.title!=='커리큘럼과 교재'&&<h3>{name(b)}</h3>}{b.fields?.period&&<p>{b.fields.period}</p>}{body(b)}</article>)}</div>
      </section>}
      {!!profiles.length&&<section id="profile" className="unit wrap"><small>About the class</small>
        {profiles.map(b=><article className="about" key={b.id}><h2>{name(b)}</h2>{body(b)}</article>)}
      </section>}
      <section className="unit wrap" id="board"><small>Class news</small><h2>공지사항과 자료실</h2>
        <div className="tabs">{(['notice','resource'] as const).map(k=><button aria-pressed={board===k} key={k} onClick={()=>{setBoard(k);setError('')}}>{k==='notice'?'공지사항':'무료 자료실'}</button>)}</div>
        {!records.length&&<p>{board==='notice'?'등록된 공지가 없습니다.':'공개 자료를 준비하고 있습니다.'}</p>}
        {records.map(b=><details key={b.id}><summary>{b.fields?.pin==='yes'?'[필독] ':''}{name(b)} <span>{b.fields?.category}　{b.fields?.date}</span></summary>{body(b)}</details>)}
        {error&&<p role="alert">{error}</p>}
      </section>
      <section id="questions" className="unit wrap"><small>Questions &amp; answers</small><h2>영어 학습 Q&amp;A</h2>
        <div className="links"><a className="cta" href={app+'/ask'}>질문하기 · 내 질문 ↗</a>
          <input type="search" placeholder="공개 질문 검색" aria-label="공개 질문 검색" value={search} onChange={e=>setSearch(e.target.value)}/></div>
        <div className="tabs">{['전체','학습','교재','수업','기타'].map(k=><button aria-pressed={filter===k} key={k} onClick={()=>setFilter(k)}>{k}</button>)}</div>
        {!questions.length&&<p>{qaError?'잠시 후 다시 확인해 주세요.':answers.length?'일치하는 공개 질문이 없습니다.':'아직 공개된 답변이 없습니다.'}</p>}
        {questions.map(q=><details key={q.id}><summary>[{q.category}] {q.title}</summary><p>{q.body}</p><strong>답변</strong><p>{q.answer}</p></details>)}
        {!!get('faq').length&&<h3>자주 묻는 질문</h3>}
        {get('faq').map(b=><details key={b.id}><summary>{b.title}</summary>{body(b)}</details>)}
      </section>
      {!!get('review').length&&<section className="unit wrap" id="reviews"><small>Reviews</small><h2>수강후기</h2>{get('review').map(b=><article key={b.id}><h3>{b.title}</h3><p>{b.fields?.author}</p>{body(b)}</article>)}</section>}
      <section id="contact" className="contact"><div className="wrap"><h2>수강 문의</h2>
        {channel?<a className="cta" href={channel} target="_blank" rel="noreferrer">카카오톡 상담 ↗</a>:<p>카카오톡 상담 채널을 준비하고 있습니다.</p>}
        {academies.map(a=><div className="line" key={a.id}><strong>{a.fields?.area} · {a.title}</strong><p>{a.fields?.address}</p><div className="links"><NumberLink value={a.fields?.phone||''}/><Out url={a.fields?.map}>지도</Out><Out url={a.link}>학원 안내</Out></div>{(a.text||a.image)&&body({...a,link:''})}</div>)}
        {doc.phones&&<p>{doc.phones}</p>}
      </div></section>
    </main>
    <footer className="wrap"><b>© {doc.brand}</b><button onClick={()=>open('이용약관')}>이용약관</button><button onClick={()=>open('개인정보 처리방침')}>개인정보 처리방침</button><a href="#home">맨 위로 ↑</a></footer>
    <dialog ref={dialog} aria-label={modal}><button className="close" onClick={()=>dialog.current?.close()}>닫기 ×</button>
      {zoom?(
        // eslint-disable-next-line @next/next/no-img-element -- full-size image
        <img src={images[zoom]} alt={modal}/>
      ):<article><h2>{modal}</h2>{modal==='이용약관'?<p>추지혜 영어의 강의 안내와 무료 자료, 질문 답변을 제공합니다. 수강 등록, 결제와 환불은 각 학원에서 진행합니다. 자료의 권리는 각 권리자에게 있습니다. 질문에 개인정보를 포함하지 마세요.</p>
        :<p>페이지 전송 과정에서 Cloudflare와 Supabase로 IP 주소 등 접속 정보가 전달됩니다. 질문 작성과 조회는 EduNote에서 처리하며 작성자가 동의하고 운영자가 승인한 질문과 답변만 홈페이지에 표시합니다. 첨부 사진은 공개하지 않습니다. 외부 동영상이나 상담 링크 이용 시 해당 서비스의 방침이 적용됩니다.</p>}</article>}
    </dialog>
  </div>
}
