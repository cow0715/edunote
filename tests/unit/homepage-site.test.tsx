// @vitest-environment jsdom
import { afterEach, expect, it } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { Site } from '@/components/homepage/studio/site'
import { starter } from '@/components/homepage/studio/model'

afterEach(cleanup)

it('keeps public sections and the course entry separate from private question actions', () => {
  render(<Site doc={starter()} images={{}} failed={false} courseReady />)
  const link = (name:string) => screen.getByRole('link',{name}).getAttribute('href')
  expect(link('공지사항')).toBe('#board')
  expect(link('자료실')).toBe('#resources')
  expect(link('질문과 답변')).toBe('#questions')
  const app = 'https://edunote-psi.vercel.app'
  expect(link('내 수업')).toBe(app+'/course')
  expect(screen.getByRole('link',{name:'내 수업'}).closest('footer')).toBeTruthy()
  const header=screen.getByRole('banner')
  expect(header.querySelector('a[href$="/course"]')).toBeNull()
  expect(header.querySelector('a[href="#contact"]')?.textContent).toBe('수강 문의')
  expect(link('내 질문')).toBe(app+'/ask?view=mine')
  expect(link('질문하기')).toBe(app+'/ask?view=write')
  expect(screen.queryByRole('link',{name:/로그인|회원가입/})).toBeNull()
})

it('only shows Talk consultation when a supported destination is set', () => {
  const props = { images:{}, failed:false }
  const doc = starter()
  const {rerender} = render(<Site {...props} doc={{...doc,channel:''}} />)
  const chat = () => screen.queryByRole('link',{name:'카카오톡 상담'})
  expect(chat()).toBeNull()
  rerender(<Site {...props} doc={{...doc,channel:'https://pf.kakao.com.invalid/chat'}} />)
  expect(chat()).toBeNull()
  for(const channel of ['https://pf.kakao.com/example/chat','https://open.kakao.com/o/example']){
    rerender(<Site {...props} doc={{...doc,channel}} />)
    const link=chat()
    expect(link?.getAttribute('href')).toBe(channel)
    expect(link?.classList.contains('kakao-consult')).toBe(true)
    expect(link?.getAttribute('rel')).toContain('noopener')
  }
})

it('searches public answers without authentication and resets the filters', () => {
  render(<Site doc={starter()} images={{}} failed={false} askBase="" answers={[
    {id:'one',category:'학습',title:'구문 질문',body:'긴 문장',answer:'주어와 동사를 찾아요.'},
    {id:'two',category:'교재',title:'교재 질문',body:'준비물',answer:'첫 수업에 안내합니다.'},
  ]} />)
  fireEvent.click(screen.getByRole('button',{name:'검색 열기'}))
  const search = screen.getByRole('searchbox',{name:'질문·답변 검색'})
  expect(document.activeElement).toBe(search)
  fireEvent.change(search,{target:{value:'주어'}})
  expect(screen.getByText('구문 질문')).toBeTruthy()
  expect(screen.queryByText('교재 질문')).toBeNull()
  fireEvent.click(screen.getByText('구문 질문'))
  expect(screen.getByRole('group',{name:'질문'}).textContent).toBe('Q긴 문장')
  expect(screen.getByRole('group',{name:'답변'}).textContent).toBe('A주어와 동사를 찾아요.')
  expect(screen.queryByText('선생님 답변')).toBeNull()
  fireEvent.click(screen.getByRole('button',{name:'검색 닫기'}))
  expect(screen.getByText('교재 질문')).toBeTruthy()
  expect(document.activeElement).toBe(screen.getByRole('button',{name:'검색 열기'}))
  fireEvent.change(search,{target:{value:'주어'}})
  fireEvent.click(screen.getByRole('button',{name:'교재'}))
  fireEvent.click(screen.getByRole('button',{name:'전체 보기'}))
  expect(screen.getByText('교재 질문')).toBeTruthy()
  expect(screen.getByRole('link',{name:'질문하기'}).getAttribute('href')).toBe('/ask?view=write')
})

it('connects the business identity to a public English lesson without a street address', () => {
  render(<Site doc={starter()} images={{}} failed={false} />)
  const info=screen.getByRole('group',{name:'사업자 정보'})
  expect(info.closest('footer')).toBeTruthy()
  for(const value of ['추에이펙스','추지혜','749-16-02797','추지혜영어']) expect(info.textContent).toContain(value)
  expect(info.textContent).not.toContain('주소')
  expect(info.querySelectorAll('dt')).toHaveLength(4)
  expect(info.textContent).not.toContain('검색어')
  expect(screen.queryByRole('link',{name:'내 수업'})).toBeNull()
  const button=screen.getByRole('button',{name:'내 수업'})
  const dialog=document.querySelector('dialog')!
  dialog.showModal=()=>dialog.setAttribute('open','')
  fireEvent.click(button)
  expect(dialog.textContent).toContain('준비하고 있습니다')
  expect(info.querySelector('a')?.getAttribute('href')).toBe('#lesson')
  expect(document.querySelector('#lesson [lang=en]')?.textContent).toContain('choices')
})
