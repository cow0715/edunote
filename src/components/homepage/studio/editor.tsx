'use client'

import { useEffect, useRef, useState } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { category, extras, newItem, removeItem, saveItem, sections, type Item, type Section } from './catalog'
import { loadImages, persist, safeLink, type Document, type Images, type Snapshot } from './model'
import { Library, Versions } from './recovery'
import { restored } from './changes'
import { Landing } from './landing'
import { Inbox } from './inbox'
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

type Page = Section | 'home' | 'questions' | 'settings'
const pages = {home:'운영 현황',...sections,questions:'질문과 답변',settings:'기본 설정'}
const date = (v?:string) => v ? new Date(v).toLocaleString('ko-KR',{timeZone:'Asia/Seoul',month:'short',day:'numeric',hour:'numeric',minute:'2-digit'}) : '없음'
const label = (b:Item) => b.title || b.alt || b.text.slice(0,45) || sections[category(b)]
const fileTypes:Record<string,string> = {'application/pdf':'pdf','audio/mpeg':'mp3'}

export function Editor({db,initial,assets,review=false}:{db:SupabaseClient;initial:Snapshot;assets:Images;review?:boolean}){
  const [snapshot,setSnapshot]=useState(initial)
  const [images,setImages]=useState(assets)
  const [page,setPage]=useState<Page>('home')
  const [query,setQuery]=useState('')
  const [item,setItem]=useState<Item>()
  const [mode,setMode]=useState<'edit'|'library'|'history'|'preview'|'settings'>('edit')
  const [settings,setSettings]=useState(initial.doc)
  const [busy,setBusy]=useState(false)
  const [message,setMessage]=useState('')
  const [pending,setPending]=useState<number>()
  const [attachment,setAttachment]=useState<File>()
  const dialog=useRef<HTMLDialogElement>(null)
  const uploaded=useRef(new Set(Object.keys(assets)))
  const {doc}=snapshot
  const rows:Item[]=doc.blocks
  const list=rows.filter(b=>category(b)===page && [b.title,b.text,b.alt,...Object.values(b.fields||{})].join(' ').toLowerCase().includes(query.trim().toLowerCase()))
  const schools=rows.filter(b=>category(b)==='academy')
  const key=item && category(item)
  useEffect(()=>{
    let active=true
    async function count(){
      const {count,error}=await db.from('homepage_question').select('id',{head:true,count:'exact'}).is('answer',null)
      if(active&&!error)setPending(count??0)
    }
    if(!review)void count()
    return ()=>{active=false}
  },[db,review,page])
  function go(next:Page){setPage(next);setQuery('');setMessage('')}
  function show(next:typeof mode,entry?:Item){
    setMessage('');setItem(entry);setMode(next);setAttachment(undefined)
    if(next==='settings')setSettings(doc)
    dialog.current?.showModal()
  }
  async function run(action:()=>Promise<void>){
    if(busy)return
    setBusy(true);setMessage('')
    try{await action()}catch(e){setMessage(e instanceof Error?e.message:'처리하지 못했습니다. 다시 시도해 주세요.')}
    finally{setBusy(false)}
  }
  async function commit(next:Document,publish=false,files=images){
    const revision=await persist(db,{...snapshot,doc:next},files,publish,uploaded.current)
    const updated=new Date().toISOString()
    setSnapshot({doc:next,revision,updated,live:publish?updated:snapshot.live})
    setImages(files)
    dialog.current?.close()
    setMessage(publish?'홈페이지에 반영했습니다.':'초안에 저장했습니다. 방문자에게 표시하려면 홈페이지 반영을 눌러 주세요.')
  }
  function patch(values:Partial<Item>){if(item)setItem({...item,...values})}
  function field(k:string,v:string){patch({fields:{...item?.fields,[k]:v}})}
  async function save(){
    if(mode==='settings'){
      if(!settings.brand.trim() || (settings.channel && !safeLink(settings.channel,true))) throw new Error('홈페이지 이름과 카카오 채팅 주소를 확인해 주세요.')
      await commit(settings);return
    }
    if(!item)return
    let next=saveItem(doc,item)
    if(attachment){
      const ext=fileTypes[attachment.type]
      if(!ext || attachment.size>10*1024*1024)throw new Error('10MB 이하 PDF 또는 MP3를 선택하세요.')
      const name=crypto.randomUUID()+'.'+ext
      const result=await db.storage.from('homepage-files').upload(name,attachment,{upsert:false})
      if(result.error)throw new Error('첨부파일을 저장하지 못했습니다.')
      const updated={...item,fields:{...item.fields,file:name,filename:attachment.name}}
      setItem(updated);setAttachment(undefined);next=saveItem(doc,updated)
    }
    await commit(next)
  }
  const status=message && <p role="status" className="hm-state">{message}</p>
  const dashboard=(Object.keys(sections) as Section[]).filter(k=>!['info','faq'].includes(k))
  return <div className="hm">
    <div className="hm-head"><div><h1>홈페이지 관리</h1><small>초안 {date(snapshot.updated)}　·　최근 반영 {date(snapshot.live)}</small></div>
      <div className="hm-tools"><button onClick={()=>show('history')}>공개 기록</button><button onClick={()=>show('preview')}>미리보기</button>
        <button className="primary" disabled={busy} onClick={()=>{if(confirm('초안의 공개 항목을 홈페이지에 반영할까요?'))void run(()=>commit(doc,true))}}>홈페이지 반영</button></div>
    </div>
    <nav aria-label="홈페이지 관리 메뉴">{(Object.keys(pages) as Page[]).map(k=><button key={k} disabled={busy} aria-pressed={page===k} onClick={()=>go(k)}>{pages[k]}{k==='questions' && !!pending && ' '+pending}</button>)}</nav>
    {status}
    <div inert={busy} className="hm-content">
      {page==='home'?<>
        <div className="hm-head"><h2>운영 현황</h2><button onClick={()=>go('questions')}>미답변 질문 {pending??'—'}건 →</button></div>
        <p>각 항목의 변경은 초안에 먼저 저장됩니다. 질문 답변은 등록 즉시 전달됩니다.</p>
        {dashboard.map(k=>{
          const entries=rows.filter(b=>category(b)===k)
          return <button key={k} className="hm-ledger" onClick={()=>go(k)}><strong>{sections[k]}</strong><span>표시 {entries.filter(b=>b.visible).length} / 전체 {entries.length}　→</span></button>
        })}
      </>:page==='settings'?<><div className="hm-head"><h2>기본 설정</h2><button onClick={()=>show('settings')}>수정</button></div>
        <p>{doc.brand}</p><p>{doc.channel||'카카오톡 상담 준비 중'}</p><p>{doc.phones}</p></>
      :page==='questions'?<Inbox db={db}/>:<>
        <div className="hm-head"><h2>{pages[page]} <small>{list.length}</small></h2>
          <div className="hm-tools"><input type="search" aria-label="항목 검색" placeholder="검색" value={query} onChange={e=>setQuery(e.target.value)}/>
          <button className="primary" onClick={()=>show('edit',newItem(page))}>＋ 등록</button></div></div>
        {page==='resource'&&<p>누구나 내려받을 수 있습니다. 재원생 전용 자료는 학습관에서 관리하세요.</p>}
        {!list.length&&<p className="hm-empty">{query?'일치하는 항목이 없습니다.':'등록된 항목이 없습니다.'}</p>}
        {list.map(b=><div className="hm-entry" key={b.id}>
          <div><small>{b.visible?'표시':'숨김'}　{b.fields?.category} {b.fields?.period} {b.fields?.start} {b.fields?.day} {b.fields?.time} {b.fields?.status}</small>
          <h3>{label(b)}</h3><p>{b.text.slice(0,100)}</p></div>
          <div className="hm-tools"><button onClick={()=>show('edit',b)}>수정</button>
            <button className="danger" onClick={()=>{if(confirm('‘'+label(b)+'’을 초안에서 삭제할까요?'))void run(()=>commit(removeItem(doc,b.id)))}}>삭제</button></div>
        </div>)}
      </>}
    </div>
    <dialog ref={dialog} className={'hm-panel hp-editor '+mode} onCancel={e=>{if(busy)e.preventDefault()}}>
      <fieldset disabled={busy} className="hp-tools">
        <div className="hm-head"><h2>{mode==='settings'?'기본 설정':mode==='preview'?'초안 미리보기':mode==='history'?'공개 기록':mode==='library'?'이미지 보관함':key&&sections[key]}</h2><button onClick={()=>dialog.current?.close()}>닫기 ×</button></div>
        {status}
        {mode==='preview'?<Landing doc={doc} images={images}/>:mode==='history'?<Versions db={db} restore={version=>{
          if(confirm('현재 초안을 공개 기록으로 교체할까요? 숨긴 항목은 유지됩니다.')) void run(async()=>{
            const loaded=await loadImages(db,version)
            Object.keys(loaded).forEach(id=>uploaded.current.add(id))
            await commit(restored(doc,version),false,{...images,...loaded})
          })
        }}/>:mode==='library'?<><button onClick={()=>setMode('edit')}>← 돌아가기</button><Library db={db} images={images} choose={(id,src)=>{
          uploaded.current.add(id);setImages(prev=>({...prev,[id]:src}));patch({image:id,alt:''});setMode('edit')
        }}/></>:<form onSubmit={e=>{e.preventDefault();void run(save)}}>
        {mode==='settings'?<>
          <label>홈페이지 이름<input required maxLength={50} value={settings.brand} onChange={e=>setSettings({...settings,brand:e.target.value})}/></label>
          <label>카카오톡 채팅 주소<input type="url" placeholder="https://pf.kakao.com/…/chat" value={settings.channel} onChange={e=>setSettings({...settings,channel:e.target.value.trim()})}/></label>
          <label>추가 연락처<textarea value={settings.phones} onChange={e=>setSettings({...settings,phones:e.target.value})}/></label>
        </>:item&&key&&<>
          <label>{key==='academy'?'학원명':key==='profile'?'이름 또는 소개 제목':key==='schedule'?'강좌명':'제목'}<textarea rows={1} maxLength={150} value={item.title} onChange={e=>patch({title:e.target.value})}/></label>
          {Object.entries(extras[key]).map(([k,name])=><label key={k}>{name}
            {k==='academy'?<select value={item.fields?.academy||''} onChange={e=>field(k,e.target.value)}>
              <option value="">{schools.length?'학원 선택':'출강 학원을 먼저 등록하세요'}</option>{schools.map(b=><option key={b.id} value={b.id}>{b.fields?.area} {b.title}</option>)}</select>
            :['pin','approved'].includes(k)?<select value={item.fields?.[k]||'no'} onChange={e=>field(k,e.target.value)}><option value="no">아니요</option><option value="yes">예</option></select>
            :<input maxLength={400} type={['start','end','date'].includes(k)?'date':'text'} value={item.fields?.[k]||''} onChange={e=>field(k,e.target.value)}/>}</label>)}
          <label>내용<textarea rows={5} maxLength={2500} value={item.text} onChange={e=>patch({text:e.target.value,formats:[]})}/></label>
          <label>{key==='academy'||key==='schedule'?'수강 신청 URL':key==='book'?'구매 URL':'관련 링크'}<input type="url" value={item.link} onChange={e=>patch({link:e.target.value.trim()})} placeholder="https://"/></label>
          {['notice','resource'].includes(key)&&<><label>첨부파일 · PDF, MP3 (최대 10MB)<input type="file" accept=".pdf,.mp3" onChange={e=>setAttachment(e.target.files?.[0])}/></label>
            {item.fields?.file&&<button type="button" onClick={()=>patch({fields:{...item.fields,file:'',filename:''}})}>{item.fields.filename} 제거</button>}</>}
          <label>사진 · JPG, PNG, WebP (최대 15MB)<input type="file" accept="image/png,image/jpeg,image/webp" onChange={e=>{
            const file=e.target.files?.[0]
            if(file)void run(async()=>{const id=crypto.randomUUID()+'.webp';const data=await compress(file);setImages(prev=>({...prev,[id]:data}));patch({image:id,alt:''})})
          }}/></label>
          <button type="button" onClick={()=>setMode('library')}>이미지 보관함</button>
          {item.image&&<>
            {/* eslint-disable-next-line @next/next/no-img-element -- private browser image */}
            <img src={images[item.image]} alt="선택한 이미지"/>
            <label>이미지 설명<input value={item.alt} onChange={e=>patch({alt:e.target.value})}/></label>
            <button type="button" onClick={()=>patch({image:'',alt:''})}>사진 제거</button>
          </>}
          <label className="hm-check"><input type="checkbox" checked={item.visible} onChange={e=>patch({visible:e.target.checked})}/>홈페이지에 표시</label>
        </>}
        <button className="primary">초안 저장</button>
        </form>}
      </fieldset>
    </dialog>
  </div>
}
