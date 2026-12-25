'use client'

import { useActionState } from 'react'
import { MessageCircle } from 'lucide-react'
import { Input } from '@/components/ui/input'
import { startClassSignup } from './actions'

type Draft = { name: string; school: string; mother_phone: string | null; father_phone: string | null }

export function ClassSignupForm({ qr, draft }: { qr: string; draft?: Draft }) {
  const [error, submit, pending] = useActionState(startClassSignup, '')
  return <form action={submit} className="grid gap-4">
    <input type="hidden" name="qr" value={qr}/>
    <fieldset disabled={pending} className="grid gap-4">
      <label className="grid gap-1.5 font-medium">이름
        <Input name="name" autoComplete="name" className="min-h-11 text-base" required maxLength={60} defaultValue={draft?.name}/>
      </label>
      <label className="grid gap-1.5 font-medium">학교
        <Input name="school" className="min-h-11 text-base" required maxLength={80} defaultValue={draft?.school}/>
      </label>
      <label className="grid gap-1.5 font-medium">어머니 휴대폰 번호
        <Input name="motherPhone" type="tel" inputMode="tel" className="min-h-11 text-base" maxLength={20}
          autoComplete="off" defaultValue={draft?.mother_phone ?? ''} aria-describedby="guardian-phone-help"/>
      </label>
      <label className="grid gap-1.5 font-medium">아버지 휴대폰 번호
        <Input name="fatherPhone" type="tel" inputMode="tel" className="min-h-11 text-base" maxLength={20}
          autoComplete="off" defaultValue={draft?.father_phone ?? ''} aria-describedby="guardian-phone-help"/>
      </label>
      <p id="guardian-phone-help" className="text-xs leading-5 text-muted-foreground">한 분 이상 입력해 주세요. 선생님이 입력된 번호로 가입 안내를 따로 보내요.</p>
    </fieldset>
    <p className="text-xs leading-5 text-muted-foreground">학생 휴대폰 번호는 카카오에서 확인해요.</p>
    {error && <p role="alert">{error}</p>}
    <button disabled={pending} type="submit" className="flex min-h-13 items-center justify-center gap-2 rounded-2xl bg-[#fee500] px-3 text-[15px] font-semibold text-black disabled:opacity-60">
      <MessageCircle aria-hidden className="size-[18px]"/> {pending ? '카카오 연결 중…' : '카카오로 등록하기'}
    </button>
  </form>
}
