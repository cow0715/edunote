'use client'
import { AlertMessage, ChoiceInput } from '@/components/ui/interaction'
import {useRef,useState} from 'react'
import {Button} from '@/components/ui/button'

export type BannerDraft={file:File,src:string}|null
type Source={image:HTMLImageElement,name:string}
function prepare(source:Source,position:number){
  const {image,name}=source
  const w=Math.min(image.naturalWidth,image.naturalHeight*2)
  const canvas=document.createElement('canvas')
  canvas.width=Math.min(800,Math.floor(w/2)*2)
  canvas.height=canvas.width/2
  const ctx=canvas.getContext('2d')!
  ctx.fillStyle='white'
  ctx.fillRect(0,0,canvas.width,canvas.height)
  ctx.drawImage(image,(image.naturalWidth-w)*position/100,(image.naturalHeight-w/2)*position/100,w,w/2,0,0,canvas.width,canvas.height)
  for(const quality of [0.96,0.9,0.8]){
    const src=canvas.toDataURL('image/jpeg',quality)
    const raw=atob(src.split(',')[1])
    if(raw.length<=500*1024)return {src,file:new File([Uint8Array.from(raw,ch=>ch.charCodeAt(0))],name.replace(/\.[^.]+$/,'')+'.jpg',{type:'image/jpeg'})}
  }
  throw Error('이미지 용량을 줄여 주세요.')
}
export function BannerEditor({src,onChange,disabled,fallback}:{src?:string,fallback?:string,onChange:(next:BannerDraft)=>void,disabled:boolean}){
  const [error,setError]=useState('')
  const [source,setSource]=useState<Source>()
  const [position,setPosition]=useState(50)
  const [drag,setDrag]=useState(false)
  const serial=useRef(0)
  function pick(file?:File){
    if(!file||disabled)return
    const index=++serial.current
    setError('')
    if(!['image/jpeg','image/png'].includes(file.type)){setError('JPG 또는 PNG 파일을 선택하세요.');return}
    const reader=new FileReader()
    reader.onerror=()=>{if(index===serial.current)setError('파일을 읽지 못했어요.')}
    reader.onload=async()=>{
      const image=new Image()
      image.src=String(reader.result)
      try{
        await image.decode()
        if(index!==serial.current)return
        const {naturalWidth:w,naturalHeight:h}=image
        if(w<500||h<250){setError('가로 500px, 세로 250px 이상의 이미지를 선택하세요.');return}
        const next={image,name:file.name}
        const original=w===2*h&&file.size<=500*1024&&w*h<=16000000
        onChange(original?{file,src:image.src}:prepare(next,50))
        setSource(w===2*h?undefined:next)
        setPosition(50)
      }catch{if(index===serial.current)setError('이미지를 처리할 수 없습니다. 다른 파일을 선택하세요.')}
    }
    reader.readAsDataURL(file)
  }
  return <div className="grid min-w-0 gap-2 text-sm">
    <label onDragOver={e=>{e.preventDefault();setDrag(true)}} onDragLeave={()=>setDrag(false)}
      onDrop={e=>{e.preventDefault();setDrag(false);pick(e.dataTransfer.files[0])}}
      className={'cursor-pointer rounded-xl border border-dashed p-4 text-center focus-within:ring-2 '+(drag?'border-primary bg-primary/10':'bg-muted/40')}>
      <input className="sr-only" type="file" disabled={disabled} aria-label="알림톡 이미지" accept="image/jpeg,image/png" onChange={e=>{pick(e.target.files?.[0]);e.target.value=''}}/>
      <span className="font-semibold text-primary">{src?'이미지 교체':'이미지 선택'}</span> 또는 여기로 끌어 놓기
      <span className="mt-1 block text-xs text-muted-foreground">JPG · PNG · 권장 800×400px · 500KB 초과 시 자동 압축</span>
    </label>
    {error&&<AlertMessage className="text-destructive">{error}</AlertMessage>}
    {source&&<label className="grid gap-1">2:1 자르기 위치 · {source.image.naturalWidth>source.image.naturalHeight*2?'좌우':'상하'}
      <ChoiceInput type="range" min={0} max={100} value={position} disabled={disabled} onChange={e=>{const value=Number(e.target.value);setPosition(value);onChange(prepare(source,value))}}/>
    </label>}
    {src?<div className="flex items-center justify-between gap-2">
      <span className="text-xs text-muted-foreground">저장 시 적용 · 원본 파일은 유지됩니다.</span>
      {src!==fallback&&<Button type="button" disabled={disabled} size="sm" variant="outline" onClick={()=>{serial.current++;setSource(undefined);setError('');onChange(null)}}>{fallback?'기본 이미지로 변경':'이미지 삭제'}</Button>}
    </div>:<p className="text-xs text-muted-foreground">첨부 이미지 없음 · 미리보기 그림은 예시입니다.</p>}
  </div>
}
