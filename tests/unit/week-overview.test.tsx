// @vitest-environment jsdom
import {afterEach,expect,it,vi} from 'vitest'
import {cleanup,fireEvent,render,screen} from '@testing-library/react'
import { WeekOverview } from '@/components/course/week-overview'

const mutate=vi.hoisted(()=>vi.fn())
vi.mock('next/navigation',()=>({useSearchParams:()=>new URLSearchParams()}))
vi.mock('@/hooks/use-attendance',()=>({useSaveAttendance:()=>({mutate,reset:vi.fn()})}))
vi.mock('@/components/course/course-panel',()=>({usePanelRefresh:()=>null}))
afterEach(()=>{cleanup();mutate.mockClear()})

function open(){
  render(<WeekOverview classId="c" weekId="w" date="2026-12-10" rows={[{
    id:'s',name:'학생',attendance:'late',note:'기존 메모',
    mock:[{title:'최신',assigned:true,score:'0 / 28점',retry:{label:'2차 재시험',remaining:[1]},answers:[{answer:1,selected:2,type:'요지'}]},
      {title:'이전',assigned:true,score:null,retry:null,answers:[]}],
    vocab:[{title:'단어',score:'2 / 3',state:'재시험 대상',retry:true,missed:[7],rounds:[]}]
  }]}/>)
}

it('keeps one row and opens all exam attempts and vocabulary details on demand',()=>{
  open()
  expect(screen.getAllByRole('row')).toHaveLength(2)
  expect(screen.getByRole('link',{name:'학생'}).getAttribute('href')).toBe('/dashboard/c/weeks/w?student=s')
  expect(screen.queryByText('이전')).toBeNull()
  expect(screen.getByText('2차 재시험')).toBeTruthy()
  fireEvent.click(screen.getByText('0 / 28점'))
  expect(screen.getByText('최초 오답 1문항')).toBeTruthy()
  expect(screen.getByText('2차 재시험 · 남은 오답 1번')).toBeTruthy()
  expect(screen.getByText('이전')).toBeTruthy()
  fireEvent.click(screen.getByRole('button',{name:'Close'}))
  fireEvent.click(screen.getByRole('button',{name:'학생 단어 시험 상세'}))
  expect(screen.getByText('틀린 문항 · 7번')).toBeTruthy()
})

it('updates only the selected student and retains the attendance note',()=>{
  open()
  fireEvent.click(screen.getByRole('button',{name:'학생 출결 수정'}))
  expect(mutate).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button',{name:'출석'}))
  expect(mutate.mock.calls[0][0]).toEqual({date:'2026-12-10',records:[{student_id:'s',status:'present',note:'기존 메모'}]})
})
