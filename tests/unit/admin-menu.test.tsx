// @vitest-environment jsdom
import { render, fireEvent, cleanup, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { AdminMenu, currentSection } from '@/components/layout/admin-menu'

vi.mock('@/app/(admin)/question-center/badge',()=>({QuestionBadge:()=>null}))
afterEach(cleanup)

it('shows results inside collapsed sections and restores the active route on clear',()=>{
  render(<AdminMenu pathname="/dashboard/english/weeks/1"/>)
  expect(screen.getByRole('link',{name:'수업 목록'}).getAttribute('aria-current')).toBe('page')
  const field=screen.getByRole('searchbox',{name:'관리 메뉴 검색'})
  fireEvent.change(field,{target:{value:'문제 은행'}})
  expect(screen.getByRole('link',{name:'문제은행'}).getAttribute('href')).toBe('/exam-bank')
  expect(screen.queryByRole('link',{name:'학생 관리'})).toBeNull()
  fireEvent.change(field,{target:{value:'일치하지 않음'}})
  expect(screen.getByRole('status').textContent).toContain('메뉴가 없어요')
  fireEvent.click(screen.getByRole('button',{name:'메뉴 검색 지우기'}))
  expect(document.activeElement).toBe(field)
  expect(screen.getByRole('link',{name:'학생 관리'})).toBeTruthy()
  expect(currentSection('/dashboard/english/weeks/1')).toBe('수업 목록')
  expect(currentSection('/dashboard-export')).toBe('EduNote')
})
