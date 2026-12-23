// @vitest-environment jsdom
import {afterEach, expect, it, vi} from 'vitest'
import {cleanup, render, screen} from '@testing-library/react'
import {JoinRecovery} from '@/components/course/join-recovery'
import {KakaoLogin} from '@/components/course/account-shell'
import CourseAccount from '@/app/course/account/page'

vi.mock('@/lib/portal-request',()=>({portalRequest:async()=>({site:'admin'})}))
vi.mock('@/lib/course-access',()=>({courseIdentity:async()=>null,staffClasses:async()=>({classes:[{id:'a'}]})}))
vi.mock('@/lib/supabase/server',()=>({createClient:async()=>({auth:{getUser:async()=>({data:{user:{email:'assistant@example.org',app_metadata:{assistant:true}}}})}})}))
vi.mock('@/components/course/student-install',()=>({StudentInstall:()=>null,StudentInstallButton:()=>null}))
vi.mock('@/components/course/action-form',()=>({ActionForm:({label}:{label:string})=><button>{label}</button>}))
afterEach(cleanup)

it.each(['parent','student'] as const)('uses one login action for %s without asking for a role',site=>{
  render(<KakaoLogin site={site} back="/lessons" notice="answer"/>)
  const button=screen.getByRole('button',{name:'카카오로 로그인'}) as HTMLButtonElement
  expect(screen.getAllByRole('button')).toHaveLength(1)
  expect(button.form?.getAttribute('action')).toBe('/api/auth/kakao/login')
  expect(Object.fromEntries(new FormData(button.form!))).toEqual({returnTo:'/lessons',notice:'answer'})
})

it('uses email account controls for assistants without a Kakao session',async()=>{
  render(await CourseAccount({searchParams:Promise.resolve({})}))
  expect(screen.getByText('assistant@example.org')).toBeTruthy()
  expect(screen.getByRole('button',{name:'비밀번호 변경'})).toBeTruthy()
  expect(screen.queryByText(/카카오/)).toBeNull()
  expect(screen.getByRole('link',{name:'담당 반으로'}).getAttribute('href')).toBe('/course/manage?role=assistant')
  expect(screen.getByRole('button',{name:'로그아웃'})).toBeTruthy()
})

it.each([false,true])('makes phone consent explicit before the first connection for guardian=%s', parent=>{
  render(<JoinRecovery parent={parent} reason="connect" retry="/api/auth/kakao/login?connect=1"/>)
  expect(screen.getByRole('heading',{name:parent?'학부모 회원가입':'학생 회원가입'})).toBeTruthy()
  expect(screen.getByText('필수 제공 항목')).toBeTruthy()
  expect(screen.getByText(/가입 전에 명부에 번호를 등록해요.*직접 입력할 필요는 없어요/)).toBeTruthy()
  expect(screen.getByText(/처음 연결하거나 다시 연결할 때만 받아요/)).toBeTruthy()
  expect(screen.getByText(parent ? /수업 명부의 보호자 번호와 대조/ : /수업 명부의 학생 번호와 대조/)).toBeTruthy()
  expect(screen.getByRole('link',{name:'카카오로 회원가입'}).getAttribute('href')).toContain('connect=1')
  expect(screen.getByRole('link',{name:'개인정보 처리방침'}).getAttribute('href')).toBe('https://chujihye.com/privacy')
})
