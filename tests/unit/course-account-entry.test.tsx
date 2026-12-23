// @vitest-environment jsdom
import {afterEach, expect, it, vi} from 'vitest'
import {cleanup, render, screen} from '@testing-library/react'
import {JoinRecovery} from '@/components/course/join-recovery'
import {KakaoLogin} from '@/components/course/account-shell'
import CourseAccount from '@/app/course/account/page'

vi.mock('@/lib/portal-request',()=>({portalRequest:async()=>({site:'admin'})}))
vi.mock('@/lib/course-access',()=>({courseIdentity:async()=>'connected'}))
vi.mock('@/components/course/student-install',()=>({StudentInstall:()=>null,StudentInstallButton:()=>null}))
vi.mock('@/components/course/action-form',()=>({ActionForm:({label}:{label:string})=><button>{label}</button>}))
afterEach(cleanup)

it.each(['admin','student'] as const)('uses one login action for %s without asking for a role',site=>{
  render(<KakaoLogin site={site} assistant={site==='admin'} back="/lessons" notice="answer"/>)
  const button=screen.getByRole('button',{name:'카카오로 로그인'}) as HTMLButtonElement
  expect(screen.getAllByRole('button')).toHaveLength(1)
  expect(button.form?.getAttribute('action')).toBe('/api/auth/kakao/login')
  expect(Object.fromEntries(new FormData(button.form!))).toEqual(site==='admin'?{role:'assistant'}:{returnTo:'/lessons',notice:'answer'})
})

it('offers one account switch and no homepage detour from class management',async()=>{
  render(await CourseAccount({searchParams:Promise.resolve({})}))
  const button=screen.getByRole('button',{name:'다른 카카오계정으로 전환'}) as HTMLButtonElement
  expect(Object.fromEntries(new FormData(button.form!))).toEqual({role:'assistant',switch:'1'})
  expect(screen.queryByText(/홈페이지 질문|학생 카카오|조교 카카오|초대코드/)).toBeNull()
  expect(screen.getByRole('link',{name:'내 수업으로'}).getAttribute('href')).toBe('/course/manage?role=assistant')
  expect(screen.getByRole('button',{name:'로그아웃'})).toBeTruthy()
})

it.each([false,true])('makes phone consent explicit before the first connection for guardian=%s', parent=>{
  render(<JoinRecovery parent={parent} reason="connect" retry="/api/auth/kakao/login?connect=1"/>)
  expect(screen.getByRole('heading',{name:parent?'자녀 리포트 연결':'내 수업 연결'})).toBeTruthy()
  expect(screen.getByText('필수 제공 항목')).toBeTruthy()
  expect(screen.getByText(/가입 전에 명부에 번호를 등록해요.*직접 입력할 필요는 없어요/)).toBeTruthy()
  expect(screen.getByText(/처음 연결하거나 다시 연결할 때만 받아요/)).toBeTruthy()
  expect(screen.getByText(parent ? /수업 명부의 보호자 번호와 대조/ : /수업 명부의 학생 번호와 대조/)).toBeTruthy()
  expect(screen.getByRole('link',{name:'카카오 전화번호 확인'}).getAttribute('href')).toContain('connect=1')
  expect(screen.getByRole('link',{name:'개인정보 처리방침'}).getAttribute('href')).toBe('https://chujihye.com/privacy')
})
