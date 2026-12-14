'use client'
import {useActionState,useState,useEffect} from 'react'
import {Button} from '@/components/ui/button'
import {Input} from '@/components/ui/input'

export function VerifyForm({action,enabled}:{action:(s:string,f:FormData)=>Promise<string>;enabled:boolean}){
  const [entering,setEntering]=useState(false)
  const [remaining,setRemaining]=useState(0)
  const [message,submit,busy]=useActionState(async(previous:string,data:FormData)=>{
    const result=await action(previous,data)
    if(result==='sent'){setRemaining(60);setEntering(true);return '문자를 요청했어요. 5분 안에 입력해 주세요.'}
    return result
  },'')
  useEffect(()=>{
    if(!remaining)return
    const timer=setTimeout(()=>setRemaining(n=>n-1),1000)
    return ()=>clearTimeout(timer)
  },[remaining])
  if(!enabled)return <p role="status" className="rounded-xl bg-muted p-4">현재 문자 인증을 사용할 수 없어요. 담당 강사에게 문의해 주세요.</p>
  return <form action={submit} className="grid gap-3">
    {entering&&<>
    <Input name="code" aria-label="문자 인증번호" placeholder="인증번호 6자리" autoComplete="one-time-code" inputMode="numeric" maxLength={6} pattern="[0-9]{6}" required/>
    <Button className="min-h-12" type="submit" name="op" value="verify" disabled={busy}>{busy?'처리 중…':'확인하고 계정 연결'}</Button>
    </>}
    <Button variant={entering?'outline':'default'} className="min-h-12" disabled={busy||remaining>0} type="submit" name="op" value="send" formNoValidate>{remaining?remaining+'초 후 다시 받기':busy?'처리 중…':entering?'인증번호 다시 받기':'인증번호 문자 받기'}</Button>
    {!entering&&<Button variant="ghost" type="button" disabled={busy} onClick={()=>setEntering(true)}>이미 인증번호를 받았어요</Button>}
    {message&&<p role="status" className="text-sm">{message}</p>}
  </form>
}
