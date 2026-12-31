// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { ResourceLibrary } from '@/components/course/resource-library'
import type { NoticeInfo } from '@/components/course/board-preferences'

const base = {section:'resource' as const, pinned:false, category:'', date:'2026-12-15', link:'', images:[]}
const posts = [
  {...base, id:'pdf', title:'2주차 독해', file:{name:'Reading.PDF',type:'pdf'}, text:'독해 본문'},
  {...base, id:'audio', title:'듣기 연습', file:{name:'Week 2.mp3',type:'mp3'}, text:'듣기 본문'},
  {...base, id:'link', title:'1~2주차 복습', file:null, link:'https://example.org', text:'공통 본문'},
]
function props(){
  const onBack = vi.fn()
  const save = vi.fn()
  const download = vi.fn((post: NoticeInfo) => post.file ? <button onClick={()=>save(post.id)}>{post.file.name} 내려받기</button> : null)
  const detail = vi.fn((post: NoticeInfo) => <p>{post.text}</p>)
  return {onBack, posts, feedback:null, message:'', download, detail, save}
}
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

it('lets phone users download without opening a detail, open only one detail and go back',()=>{
  const data = props()
  render(<ResourceLibrary {...data}/>)
  expect(screen.getByRole('heading',{name:'자료실'})).toBeTruthy()
  fireEvent.click(screen.getByText('Reading.PDF 내려받기'))
  expect(data.save).toHaveBeenCalledWith('pdf')
  expect(data.detail).not.toHaveBeenCalled()
  fireEvent.click(screen.getByText('2주차 독해'))
  expect(screen.getByText('독해 본문')).toBeTruthy()
  fireEvent.click(screen.getByText('듣기 연습'))
  expect(screen.queryByText('독해 본문')).toBeNull()
  expect(screen.getByText('듣기 본문')).toBeTruthy()
  fireEvent.click(screen.getByText('듣기 연습'))
  expect(screen.queryByText('듣기 본문')).toBeNull()
  fireEvent.click(screen.getByRole('button',{name:'뒤로가기'}))
  expect(data.onBack).toHaveBeenCalledOnce()
})

it('combines week, file type and search and keeps multi-week resources unassigned',()=>{
  render(<ResourceLibrary {...props()}/>)
  fireEvent.change(screen.getByLabelText('주차'),{target:{value:'2'}})
  expect(screen.getByText('자료 2개')).toBeTruthy()
  expect(screen.queryByText('1~2주차 복습')).toBeNull()
  fireEvent.change(screen.getByLabelText('자료 종류'),{target:{value:'PDF'}})
  expect(screen.getByText('자료 1개')).toBeTruthy()
  fireEvent.change(screen.getByLabelText('자료 검색'),{target:{value:'reading.pdf'}})
  expect(screen.getByText('2주차 독해')).toBeTruthy()
  fireEvent.change(screen.getByLabelText('자료 검색'),{target:{value:'듣기본문'}})
  expect(screen.getByText('조건에 맞는 자료가 없어요.')).toBeTruthy()
  fireEvent.click(screen.getByText('전체 보기'))
  expect(screen.getByText('자료 3개')).toBeTruthy()
  fireEvent.change(screen.getByLabelText('자료 검색'),{target:{value:'공통본문'}})
  expect(screen.getByText('1~2주차 복습')).toBeTruthy()
})

it('shows one tablet detail at a time, changing selection when filtered out',()=>{
  vi.stubGlobal('matchMedia',()=>({matches:true,addEventListener:vi.fn(),removeEventListener:vi.fn()}))
  render(<ResourceLibrary {...props()}/>)
  expect(screen.getByRole('article').textContent).toContain('Reading.PDF 내려받기')
  expect(screen.getByRole('article').textContent).toContain('독해 본문')
  fireEvent.click(screen.getByRole('button',{name:'듣기 연습'}))
  expect(screen.getByRole('article').textContent).toContain('듣기 본문')
  fireEvent.change(screen.getByLabelText('자료 종류'),{target:{value:'링크'}})
  expect(screen.getByRole('article').textContent).toContain('공통 본문')
  expect(screen.queryByText('듣기 본문')).toBeNull()
})

it('hides a stale list, download error and open detail while loading or when access is lost',()=>{
  const data = props()
  const view = render(<ResourceLibrary {...data} showPublicResources message="파일 오류"/>)
  expect(screen.getByRole('main').lastElementChild?.contains(screen.getByRole('link',{name:'공개 학습 자료'}))).toBe(true)
  fireEvent.click(screen.getByText('2주차 독해'))
  expect(screen.getByRole('alert').textContent).toBe('파일 오류')
  data.detail.mockClear()
  data.download.mockClear()
  for (const status of ['불러오는 중…','다시 로그인하기','접근할 수 없어요.']) {
    view.rerender(<ResourceLibrary {...data} showPublicResources message="파일 오류" feedback={<p>{status}</p>}/>)
    expect(screen.getByText(status)).toBeTruthy()
    expect(screen.queryByText('파일 오류')).toBeNull()
    expect(screen.queryByRole('link',{name:'공개 학습 자료'})).toBeNull()
    expect(screen.queryByText('2주차 독해')).toBeNull()
    expect(screen.queryByText('독해 본문')).toBeNull()
    expect(data.download).not.toHaveBeenCalled()
    expect(data.detail).not.toHaveBeenCalled()
  }
  view.rerender(<ResourceLibrary {...data} showPublicResources posts={[]}/>)
  expect(screen.getByRole('link',{name:'공개 학습 자료'})).toBeTruthy()
  expect(screen.getByText('등록된 자료가 없어요.')).toBeTruthy()
})
