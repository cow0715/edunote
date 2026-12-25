// @vitest-environment jsdom
import {afterEach,expect,it,vi} from 'vitest'
import {cleanup,render,screen} from '@testing-library/react'
import {SeasonBoard} from '@/components/homepage/revision/season-board'
import {loadWebsiteBoard} from '@/components/homepage/revision/live-board'

afterEach(()=>{cleanup();vi.unstubAllGlobals()})
const title={id:'lesson',title:'1회 해설',family:true,board:'resources' as const}
function board(id='',family=true){
  return <SeasonBoard kind="resources" band={null} notices={[]} params={new URLSearchParams({id})}
    data={{items:[],answers:[],locked:[{...title,family}],download:vi.fn()}}/>
}
it('renders real locked titles without placeholder posts or anonymous files',()=>{
  const view=render(board())
  expect(screen.getByLabelText('잠금')).toBeTruthy()
  expect(screen.queryByText(/추세전환_W1/)).toBeNull()
  view.rerender(board('locked:lesson'))
  expect(screen.getByText('학생 로그인').getAttribute('href')).toBe('https://student.chujihye.com/#board=lesson')
  expect(screen.getByText('학부모 로그인').getAttribute('href')).toBe('https://parent.chujihye.com/#board=lesson')
  expect(screen.queryByText('다운로드')).toBeNull()
  view.rerender(board('locked:lesson',false))
  expect(screen.queryByText('학부모 로그인')).toBeNull()
})
it('leaves public Q&A independent of course membership',async()=>{
  const fetcher=vi.fn().mockResolvedValue(Response.json([]))
  vi.stubGlobal('fetch',fetcher)
  const data=await loadWebsiteBoard('questions')
  expect(fetcher).toHaveBeenCalledOnce()
  expect(fetcher.mock.calls[0][0]).toContain('homepage_answers')
  render(<SeasonBoard kind="questions" band={null} notices={[]} params={new URLSearchParams()} data={data}/>)
  expect(screen.getByText('질문하기').getAttribute('href')).toBe('https://chujihye.com/ask/write')
})
