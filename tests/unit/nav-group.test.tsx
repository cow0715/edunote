// @vitest-environment jsdom
import {render, fireEvent, cleanup} from '@testing-library/react'
import {afterEach, expect, it} from 'vitest'
import {NavGroup} from '@/components/layout/nav-group'

afterEach(cleanup)
it('collapses only the resources group and reveals nested active routes',()=>{
  const group=(pathname:string,title='문항 / 자료')=>
    <NavGroup pathname={pathname} section={{title,items:[{href:'/exam-bank'}]}}>문제은행</NavGroup>
  const view=render(group('/question-center'))
  const menu=()=>view.container.querySelector('details')
  expect(menu()?.open).toBe(false)
  fireEvent.click(view.getByText('문항 / 자료'))
  expect(menu()?.open).toBe(true)
  fireEvent.click(view.getByText('문항 / 자료'))
  expect(menu()?.open).toBe(false)
  view.rerender(group('/exam-bank/123'))
  expect(menu()?.open).toBe(true)
  view.rerender(group('/exam-bank-other'))
  expect(menu()?.open).toBe(false)
  for(const title of ['수업 운영','운영 관리']){
    view.rerender(group('/dashboard',title))
    expect(menu()).toBeNull()
  }
})
