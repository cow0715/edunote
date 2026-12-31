// @vitest-environment jsdom
import {afterEach,expect,it,vi} from 'vitest'
import {cleanup,render,screen,fireEvent} from '@testing-library/react'
import {mockWorkRow,TaskLink} from '@/components/course/course-weekly-card'
import {StudentTouch} from '@/components/course/student-touch'
import {WrongItem} from '@/components/course/course-type-analysis'

const state=vi.hoisted(()=>({pending:false}))
vi.mock('next/link',()=>({useLinkStatus:()=>state,default:({children,href,className}:{children:React.ReactNode;href:string;className:string})=><a href={href} className={className}>{children}</a>}))
afterEach(()=>{cleanup();state.pending=false;vi.unstubAllGlobals()})
it('puts the title, icon, action and note inside one link and shows route progress',()=>{
  const row=mockWorkRow({exam:{id:'mock',title:'하프 1회'},weekId:'w',attempted:false,grade:null,left:0,roundCount:0,own:true,studentHome:true,overview:true,href:'/course/task/omr/mock'})
  const view=render(<>{row.body}</>)
  const link=screen.getByRole('link')
  expect(link.getAttribute('href')).toBe('/course/task/omr/mock')
  const hit=vi.fn((e:Event)=>e.preventDefault())
  link.addEventListener('click',hit)
  fireEvent.click(screen.getByText('하프 1회'))
  fireEvent.click(screen.getByText('답안 입력 전'))
  fireEvent.click(link.querySelector('svg')!)
  expect(hit).toHaveBeenCalledTimes(3)
  state.pending=true
  view.rerender(<TaskLink task={{name:'과제',note:'미완료 2개'}} href="/course/task/homework/w">남은 과제 체크하기</TaskLink>)
  expect(screen.getByText('화면 여는 중…')).toBeTruthy()
})
it('uses an active explanation link when a package exists',()=>{
  render(<WrongItem type="주제" exam={{id:'exam',title:'시험',package_name:'paper'}} question={{number:2} as Parameters<typeof WrongItem>[0]['question']}/>)
  const link=screen.getByRole('link',{name:'2번 주제 해설 보기'})
  expect(link.getAttribute('href')).toBe('/course/review/exam/2')
  expect(screen.getAllByRole('link')).toHaveLength(1)
})
it.each(['student','parent','admin'])('limits touch styles to the student portal on %s',site=>{
  vi.stubGlobal('location',{hostname:site+'.chujihye.com'})
  const view=render(<StudentTouch/>)
  expect(document.body.hasAttribute('data-student-touch')).toBe(site==='student')
  view.unmount()
  expect(document.body.hasAttribute('data-student-touch')).toBe(false)
})
