'use client'

import {useRef,useState} from 'react'
import {Button} from '@/components/ui/button'
import {Dialog,DialogContent,DialogTitle,DialogDescription} from '@/components/ui/dialog'
import {uniqueGuardians,type GuardianTarget} from '@/lib/guardian-targets'


const key=(row:GuardianTarget)=>row.id+':'+row.role

export function GuardianBatch({targets,classId}:{targets:GuardianTarget[];classId:string}){
  const [list,setList]=useState<GuardianTarget[]|null>(null)
  const [picked,setPicked]=useState<string[]>([])
  const [phase,setPhase]=useState<'select'|'review'|'sending'|'done'>('select')
  const [results,setResults]=useState<Record<string,string>>({})
  const lock=useRef(false)
  const rows=list??[]
  const selected=rows.filter(row=>picked.includes(key(row)))
  const recipients=uniqueGuardians(selected)
  const choosing=phase==='select'
  const busy=phase==='sending'
  const all=rows.length>0&&rows.length===picked.length

  async function send(){
    if(lock.current||phase!=='review'||!recipients.length)return
    lock.current=true
    setPhase('sending')
    for(const row of recipients){
      let note:string
      try{note=await (await import('./signup-alimtalk-actions')).sendSelectedGuardian(classId,row.id,row.role,row.phone)}
      catch{note='결과 확인 필요 · 발송 이력을 확인하세요'}
      setResults(prev=>({...prev,[key(row)]:note}))
    }
    setPhase('done')
  }
  return <>
    <Button variant="outline" className="min-h-11" onClick={()=>{
      lock.current=false
      setList(targets)
      setPicked([])
      setResults({})
      setPhase('select')
    }}>보호자 가입 안내 일괄 발송</Button>
    <Dialog open={!!list} onOpenChange={v=>{if(!v&&!busy)setList(null)}}>
      <DialogContent showCloseButton={!busy} className="left-auto right-0 top-0 h-dvh max-w-full translate-x-0 translate-y-0 grid-rows-[auto_minmax(0,1fr)_auto] gap-0 rounded-none p-0 sm:max-w-[480px]">
        <header className="border-b p-5 pr-12">
          <DialogTitle>{choosing?'보호자 가입 안내':phase==='review'?'받는 분 확인':busy?'알림톡 발송 중':'발송 결과'}</DialogTitle>
          <DialogDescription className="mt-2">{choosing?'현재 목록에서 학생 가입이 완료된 미가입 보호자만 표시해요.':busy?'완료될 때까지 이 화면을 열어 두세요.':phase==='done'?'접수 결과를 확인하세요. 실제 도착 여부는 발송 이력에서 확인해 주세요.':'학부모 리포트 로그인 안내를 알림톡으로 보냅니다. 이미 가입했거나 번호가 변경된 경우는 제외합니다.'}</DialogDescription>
        </header>
        <div className="min-h-0 overflow-y-auto px-5">
          {!rows.length?<p className="py-8 text-sm">발송 대상이 없어요. 학생 가입 상태와 검색 조건을 확인하세요.</p>:choosing&&
            <label className="flex min-h-14 items-center gap-3 text-sm font-bold"><input type="checkbox" className="size-5" checked={all} onChange={()=>setPicked(all?[]:rows.map(key))}/>전체 선택 ({rows.length})</label>}
          {(choosing?rows:recipients).map(row=>{
            const id=key(row)
            return <label key={id} className="flex min-h-16 items-center gap-3 border-t py-3 text-sm">
              {choosing&&<input type="checkbox" className="size-5 shrink-0" checked={picked.includes(id)} onChange={()=>setPicked(prev=>prev.includes(id)?prev.filter(v=>v!==id):[...prev,id])}/>}
              <span className="min-w-0 break-words"><b>{row.name} · {row.label}</b>
                {!choosing&&selected.filter(s=>s.phone===row.phone&&key(s)!==id).map(s=><span key={key(s)} className="block">{s.name} · {s.label}</span>)}
                <span className="block text-muted-foreground">{row.phone.replace(/^(\d{3})(\d+)(\d{4})$/,'$1-$2-$3')}</span>
                {results[id]&&<strong className="block">{results[id]}</strong>}
              </span>
            </label>
          })}
        </div>
        <footer className="border-t p-5">
          {selected.length>recipients.length&&<p className="mb-2 text-sm">같은 번호는 한 번만 보내요. 중복 {selected.length-recipients.length}건 제외</p>}
          {busy?<p role="status">{Object.keys(results).length} / {recipients.length}건 처리 중</p>:
            phase==='done'?<Button className="min-h-12 w-full" onClick={()=>setList(null)}>닫기</Button>:
            choosing?<Button className="min-h-12 w-full" disabled={!picked.length} onClick={()=>setPhase('review')}>선택한 {recipients.length}건 확인</Button>:
            <div className="flex gap-2"><Button variant="outline" className="min-h-12" onClick={()=>setPhase('select')}>다시 선택</Button><Button className="min-h-12 flex-1" onClick={send}>{recipients.length}건 알림톡 보내기</Button></div>}
        </footer>
      </DialogContent>
    </Dialog>
  </>
}
