'use client'

import {SignupProgress} from '@/components/course/signup-progress'
import { useActionState, useState } from 'react'
import { MessageCircle } from 'lucide-react'
import { Input } from '@/components/ui/input'
import { startClassSignup } from './actions'

type Draft = { name: string; school: string; mother_phone: string | null; father_phone: string | null }

export function ClassSignupForm({ qr, draft }: { qr: string; draft?: Draft }) {
  const [error, submit, pending] = useActionState(startClassSignup, '')
  const [fields,setFields]=useState({name:draft?.name??'',school:draft?.school??'',motherPhone:draft?.mother_phone??'',fatherPhone:draft?.father_phone??''})
  function field(key:keyof typeof fields){
    return {value:fields[key],onChange:(e:React.ChangeEvent<HTMLInputElement>)=>setFields({...fields,[key]:e.target.value})}
  }
  return <form action={submit} aria-busy={pending} className="grid gap-4">
    <input type="hidden" name="qr" value={qr}/>
    <fieldset disabled={pending} className="grid gap-4">
      <label className="grid gap-1.5 font-medium">이름
        <Input name="name" autoComplete="name" className="min-h-11 text-base" required maxLength={60} {...field('name')}/>
      </label>
      <label className="grid gap-1.5 font-medium">학교
        <Input name="school" className="min-h-11 text-base" required maxLength={80} {...field('school')}/>
      </label>
      <label className="grid gap-1.5 font-medium">어머니 휴대폰 번호
        <Input name="motherPhone" type="tel" inputMode="tel" className="min-h-11 text-base" maxLength={20}
          autoComplete="off" {...field('motherPhone')} aria-describedby="guardian-phone-help"/>
      </label>
      <label className="grid gap-1.5 font-medium">아버지 휴대폰 번호
        <Input name="fatherPhone" type="tel" inputMode="tel" className="min-h-11 text-base" maxLength={20}
          autoComplete="off" {...field('fatherPhone')} aria-describedby="guardian-phone-help"/>
      </label>
      <p id="guardian-phone-help" className="text-xs leading-5 text-muted-foreground">한 분 이상 입력해 주세요. 선생님이 입력된 번호로 가입 안내를 따로 보내요.</p>
    </fieldset>
    <p className="text-xs leading-5 text-muted-foreground">학생 휴대폰 번호는 카카오에서 확인해요.</p>
    {error && <p role="alert">{error}</p>}
    <button disabled={pending} type="submit" className="flex min-h-13 items-center justify-center gap-2 rounded-2xl bg-[#fee500] px-3 text-[15px] font-semibold text-black disabled:opacity-60">
      {pending ? <SignupProgress label="가입 정보 확인 중…"/> : <><MessageCircle aria-hidden className="size-[18px]"/> 카카오로 등록하기</>}
    </button>
  </form>
}
