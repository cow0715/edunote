'use client'
import { ActionControl, AlertMessage } from '@/components/ui/interaction'

import { useActionState, useEffect, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { WriteStatus } from '@/components/course/write-status'
import { Input } from '@/components/ui/input'

export function VerifyForm({ action, enabled }: {
  action: (previous: string, form: FormData) => Promise<string>
  enabled: boolean
}) {
  const [entering, setEntering] = useState(false)
  const [remaining, setRemaining] = useState(0)
  const [code, setCode] = useState('')
  const input = useRef<HTMLInputElement>(null)
  const [message, submit, busy] = useActionState(async (previous: string, data: FormData) => {
    const result = await action(previous, data)
    if (result === 'sent') {
      setRemaining(60)
      setEntering(true)
      setCode('')
      return ''
    }
    if (data.get('op') !== 'send') setCode('')
    return result
  }, '')

  useEffect(() => {
    if (entering && !busy) input.current?.focus()
  }, [entering, busy])

  useEffect(() => {
    if (!remaining) return
    const timer = setTimeout(() => setRemaining(n => n - 1), 1000)
    return () => clearTimeout(timer)
  }, [remaining])

  if (!enabled) return <p role="status" className="rounded-xl bg-muted p-4">현재 문자 인증을 사용할 수 없어요. 담당 강사에게 문의해 주세요.</p>
  return <form action={submit} aria-busy={busy} className="grid gap-3">
    {entering && <>
      <label htmlFor="otp" className="font-semibold">문자로 받은 인증번호 6자리</label>
      <Input ref={input} id="otp" name="code" autoComplete="one-time-code" inputMode="numeric"
        className="h-14 text-center text-xl font-semibold tracking-[0.35em] tabular-nums"
        value={code} readOnly={busy} required pattern="[0-9]{6}" aria-describedby="otp-help"
        onChange={event => {
          const digits = event.currentTarget.value.replace(/\D/g, '')
          if (busy || digits.length > 6) return
          setCode(digits)
          if (digits.length === 6) {
            event.currentTarget.value = digits
            event.currentTarget.form?.requestSubmit()
          }
        }}/>
      <p id="otp-help" className="text-sm text-muted-foreground">5분 안에 입력하면 현재 카카오 계정이 자동으로 연결돼요.</p>
      <ActionControl type="submit" hidden disabled={busy}>인증번호 확인</ActionControl>
    </>}
    {busy ? <p className="py-3 text-center text-sm"><WriteStatus>{code.length === 6 ? '인증번호 확인 중…' : '문자 요청 중…'}</WriteStatus></p>
      : message && <AlertMessage className="text-sm text-destructive">{message}</AlertMessage>}
    <Button variant={entering ? 'ghost' : 'action'} className="min-h-[52px] rounded-[15px] text-base" disabled={busy || remaining > 0}
      type="submit" name="op" value="send" formNoValidate>
      {remaining ? remaining+'초 후 다시 받기' : entering ? '인증번호 다시 받기' : '인증번호 받기'}
    </Button>
    {!entering && <ActionControl className="min-h-11 text-sm text-muted-foreground" type="button" disabled={busy}
      onClick={() => setEntering(true)}>이미 받은 인증번호 입력</ActionControl>}
  </form>
}
