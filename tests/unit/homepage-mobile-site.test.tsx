// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { Site } from '@/components/homepage/studio/site'
import { sample, sampleResources } from '../fixtures/homepage-data'

const props = {doc:sample, images:{}, failed:false, example:true}

afterEach(() => {
  cleanup()
  window.history.replaceState(null, '', '/')
  vi.restoreAllMocks()
})

it('puts the selected area first for enquiries and keeps other locations accessible', () => {
  const {container} = render(<Site {...props}/>)
  const schedule = within(container.querySelector<HTMLElement>('#time')!)
  const contacts = container.querySelector('#contact')!
  fireEvent.click(schedule.getByRole('button',{name:'평촌'}))
  expect(schedule.getByRole('link',{name:'평촌 학원 위치와 연락처'}).getAttribute('href')).toBe('#contact')
  expect(contacts.querySelector('.line')?.textContent).toContain('평촌')
  expect(contacts.querySelectorAll('.line')).toHaveLength(4)
  expect(contacts.querySelector('.selected')?.textContent).toContain('031-XXX-1104')
  expect(contacts.querySelector('a[href^="tel:"]')).toBeNull()
  fireEvent.click(schedule.getByRole('button',{name:'전체'}))
  expect(contacts.querySelector('.line')?.textContent).toContain('대치')
  expect(contacts.querySelector('.selected')).toBeNull()
})

it('dismisses the menu with one outside tap and returns focus to the toggle', () => {
  const {container} = render(<Site {...props}/>)
  const toggle = container.querySelector('button.menu')!
  fireEvent.click(toggle)
  fireEvent.click(screen.getByRole('button',{name:'메뉴 바깥 닫기'}))
  expect(toggle.getAttribute('aria-expanded')).toBe('false')
  expect(document.activeElement).toBe(toggle)
  expect(container.querySelector('[open]')).toBeNull()
})

it('follows board hash navigation and downloads without opening a post, including retry', async () => {
  const download = vi.fn().mockRejectedValueOnce(new Error()).mockResolvedValueOnce(undefined)
  const {container} = render(<Site {...props} download={download}/>)
  const board = within(screen.getByRole('group',{name:'게시판'}))
  window.history.replaceState(null, '', '/#resources')
  fireEvent(window,new Event('hashchange'))
  expect(board.getByRole('button',{name:'자료실'}).getAttribute('aria-pressed')).toBe('true')
  const post = container.querySelector<HTMLElement>('#post-resource-syntax')!.parentElement!
  const button = within(post).getByRole('button',{name:sampleResources[0].title+' 다운로드'})
  expect(button.textContent).toBe('')
  expect(button.title).toBe('다운로드')
  expect(button.querySelector('svg')).toBeTruthy()
  fireEvent.click(button)
  expect(button.hasAttribute('disabled')).toBe(true)
  await within(post).findByRole('alert')
  expect(button.getAttribute('aria-label')).toContain('다시 다운로드')
  fireEvent.click(button)
  expect(download).toHaveBeenNthCalledWith(2, 'sample-syntax', sampleResources[0].fields?.filename)
  expect(post.querySelector('details')?.open).toBe(false)
  expect(within(post).queryByRole('alert')).toBeNull()
  fireEvent.click(board.getByRole('button',{name:'공지사항'}))
  expect(window.location.hash).toBe('#board')
  expect(container.querySelector('#board')?.getAttribute('data-active')).toBe('true')
})

it('keeps the selected mobile board in the URL when arriving by scrolling', () => {
  const {container} = render(<Site {...props}/>)
  window.history.replaceState(null, '', '/teacher?source=published#time')
  const tabs=within(screen.getByRole('group',{name:'게시판'}))
  fireEvent.click(tabs.getByRole('button',{name:'자료실'}))
  expect(window.location.hash).toBe('#resources')
  expect(window.location.search).toBe('?source=published')
  expect(container.querySelector('#resources')?.getAttribute('data-active')).toBe('true')
})

it('downloads file-only posts from their title and never expands empty rows', async () => {
  const download=vi.fn().mockResolvedValue(undefined)
  const resource={...sampleResources[0],text:''}
  const notice={...resource,id:'just-title',title:'개강일 변경',section:'notice' as const,fields:{}}
  const doc={...sample,blocks:[resource,notice]}
  const {container}=render(<Site {...props} doc={doc} download={download}/>)
  expect(container.querySelector('.boards details')).toBeNull()
  const button=screen.getByRole('button',{name:resource.title+' 다운로드'})
  expect(button.textContent).toContain(resource.title)
  fireEvent.click(button)
  expect(download).toHaveBeenCalledWith(resource.fields?.file,resource.fields?.filename)
  await screen.findByRole('button',{name:resource.title+' 다운로드'})
  expect(container.querySelector('#post-just-title')?.textContent).toBe('개강일 변경')
})

it('uses horizontal swipes to cycle reviews and ignores scrolling and multi-touch', () => {
  const {container} = render(<Site {...props}/>)
  const review = container.querySelector('#reviews article')!
  const first = review.textContent
  function swipe(dx:number,dy:number,count=1) {
    fireEvent.touchStart(review,{touches:Array(count).fill({clientX:160,clientY:160})})
    fireEvent.touchEnd(review,{touches:[],changedTouches:[{clientX:160+dx,clientY:160+dy}]})
  }
  swipe(-62,120)
  swipe(15,0)
  swipe(110,0,2)
  expect(review.textContent).toBe(first)
  swipe(-90,10)
  expect(review.textContent).toContain('선택지를 읽기 전에')
  swipe(90,0)
  expect(review.textContent).toBe(first)
  swipe(90,0)
  expect(review.textContent).toContain('맞힌 문제도')
})

it('keeps public answers searchable and only offers available private actions', () => {
  const answers = [{id:'1',category:'학습',title:'기출 질문',body:'독해',answer:'답변'}]
  const {container,rerender} = render(<Site {...props} answers={answers} askStatus="offline"/>)
  const panel = within(container.querySelector<HTMLElement>('#questions')!)
  expect(panel.queryByRole('link')).toBeNull()
  expect(panel.queryByText(/준비 중/)).toBeNull()
  fireEvent.change(panel.getByRole('searchbox'),{target:{value:'독해'}})
  expect(panel.getByText('기출 질문')).toBeTruthy()
  rerender(<Site {...props} answers={answers} askStatus="paused"/>)
  expect(panel.getByRole('link',{name:'내 질문'})).toBeTruthy()
  expect(panel.queryByRole('link',{name:'질문하기'})).toBeNull()
})

it('distinguishes the academy terms from the question privacy and contact link', () => {
  const {container} = render(<Site {...props} askBase="" />)
  const dialog = container.querySelector('dialog')!
  dialog.showModal = () => { dialog.open = true }
  dialog.close = () => { dialog.open = false }
  fireEvent.click(screen.getByRole('button',{name:'이용약관'}))
  expect(within(dialog).getByText('자료 이용')).toBeTruthy()
  expect(within(dialog).getByRole('button',{name:'닫기'}).textContent).toBe('')
  const contacts = within(dialog).getByRole('link',{name:'출강 학원 연락처'})
  expect(contacts.getAttribute('href')).toBe('#contact')
  fireEvent.click(contacts)
  expect(dialog.open).toBe(false)
  dialog.scrollTop = 200
  fireEvent.click(screen.getByRole('button',{name:'개인정보 처리방침'}))
  expect(dialog.scrollTop).toBe(0)
  expect(dialog.textContent).toContain('사진은 공개하지 않습니다.')
  expect(within(dialog).getByRole('link',{name:'개인정보 처리 안내와 문의처'}).getAttribute('href')).toBe('/ask/privacy')
  expect(within(dialog).queryByText('자료 이용')).toBeNull()
  fireEvent.click(within(dialog).getByRole('button',{name:'닫기'}))
  expect(dialog.open).toBe(false)
  expect(screen.getByRole('link',{name:'맨 위로'}).textContent).toBe('')
})
