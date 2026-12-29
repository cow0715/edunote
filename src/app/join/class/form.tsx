'use client'
import { ActionControl, AlertMessage } from '@/components/ui/interaction'

import {SignupProgress} from '@/components/course/signup-progress'
import { useActionState, useState } from 'react'
import { kakaoButton, KakaoSymbol } from '@/components/course/kakao-button'
import { Input } from '@/components/ui/input'
import { SchoolField } from '@/components/students/school-field'
import { startClassSignup } from './actions'

type Draft = { name: string; school: string; mother_phone: string | null; father_phone: string | null }

export function ClassSignupForm({ qr, draft }: { qr: string; draft?: Draft }) {
  const [error, submit, pending] = useActionState(startClassSignup, '')
  const [fields,setFields]=useState({name:draft?.name??'',motherPhone:draft?.mother_phone??'',fatherPhone:draft?.father_phone??''})
  function field(key:keyof typeof fields){
    return {value:fields[key],onChange:(e:React.ChangeEvent<HTMLInputElement>)=>setFields({...fields,[key]:e.target.value})}
  }
  return <form action={submit} aria-busy={pending} className="grid min-w-0 gap-4">
    <input type="hidden" name="qr" value={qr}/>
    <fieldset disabled={pending} className="grid min-w-0 gap-4 [&_input]:min-h-12">
      <label className="grid gap-1.5 font-medium">학생 이름
        <Input name="name" placeholder="학생 이름을 입력해 주세요" autoComplete="name" className="min-h-11 text-base" required maxLength={60} {...field('name')}/>
      </label>
      <SchoolField initialName={draft?.school}/>
      <label className="grid gap-1.5 font-medium">어머니 휴대폰 번호
        <Input name="motherPhone" type="tel" inputMode="tel" className="min-h-11 text-base" maxLength={20}
          autoComplete="off" {...field('motherPhone')} aria-describedby="guardian-phone-help"/>
      </label>
      <label className="grid gap-1.5 font-medium">아버지 휴대폰 번호
        <Input name="fatherPhone" type="tel" inputMode="tel" className="min-h-11 text-base" maxLength={20}
          autoComplete="off" {...field('fatherPhone')} aria-describedby="guardian-phone-help"/>
      </label>
      <p id="guardian-phone-help" className="text-xs leading-5 text-muted-foreground">한 분 이상 입력해 주세요. 등록한 번호로 가입 안내와 등원 알림을 받을 수 있어요.</p>
    </fieldset>
    <p className="text-xs leading-5 text-muted-foreground">학생 휴대폰 번호는 카카오에서 확인해요.</p>
    {error && <AlertMessage>{error}</AlertMessage>}
    <ActionControl disabled={pending} type="submit" className={kakaoButton}>
      {pending ? <SignupProgress label="가입 정보 확인 중…"/> : <><KakaoSymbol/>카카오로 등록하기</>}
    </ActionControl>
  </form>
}
