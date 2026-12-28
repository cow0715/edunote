// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import ClinicPage from '@/app/(admin)/clinic/page'

const save = vi.hoisted(()=>vi.fn())
vi.mock('@/hooks/use-clinic',()=>{
  const classes = [{id:'a',name:'기본반'},{id:'b',name:'심화반'},{id:'c',name:'신규반'}]
  const students = classes.slice(0,2).map((c,i)=>({id:c.id,name:'학생'+i,classes:[c]}))
  const slots = ['a','b'].map((class_id,i)=>({id:String(i),class_id,weekday:'mon',is_active:true,starts_at:i?'16:00':'18:00',ends_at:'19:00'}))
  return {
    useClinic:()=>({data:{classes,students,slots,enrollments:students.map((s,i)=>({student_id:s.id,clinic_slot_id:String(i),start_date:'2020-01-01'}))}}),
    useSaveClinicSlots:()=>({mutate:save}),
    useSaveClinicAttendance:()=>({mutate:save}), useSaveClinicEnrollment:()=>({}),
    useClinicAttendance:()=>({data:{slot:slots[0],enrollments:[{student_id:'a'}],attendance:[{student_id:'a',status:'absent',scanned_at:'2026-01-01T06:20:00Z',qr_review:true}]}}),
  }
})

afterEach(()=>{cleanup(); vi.restoreAllMocks(); save.mockClear()})

it('반 선택은 시간표와 배정 명단을 함께 바꾸고 미저장 변경을 보호한다',()=>{
  render(<ClinicPage/>)
  expect(screen.queryByText('출석 현황')).toBeNull()
  fireEvent.change(screen.getByLabelText('반 선택'),{target:{value:'b'}})
  expect(screen.queryByText('학생0')).toBeNull()
  expect(screen.getByText('학생1')).toBeTruthy()
  fireEvent.change(screen.getByLabelText('반 선택'),{target:{value:'all'}})
  fireEvent.click(screen.getByText('운영 설정'))
  const scope=screen.getByLabelText('적용 반') as HTMLSelectElement
  const select=(value:string)=>fireEvent.change(scope,{target:{value}})
  const start=()=>screen.getByLabelText('월 시작 시각') as HTMLInputElement
  select('a')
  expect(start().value).toBe('18:00')
  select('b')
  expect(start().value).toBe('16:00')
  fireEvent.change(start(),{target:{value:'15:30'}})
  vi.spyOn(window,'confirm').mockReturnValue(false)
  select('a')
  expect(scope.value).toBe('b')
  expect(start().value).toBe('15:30')
  fireEvent.click(screen.getByRole('button',{name:'시간표 저장'}))
  expect(save.mock.calls[0][0]).toMatchObject({class_id:'b',slots:expect.arrayContaining([expect.objectContaining({starts_at:'15:30'})])})
})

it('학생이 없는 반은 빈 시간표에서 직접 요일을 연다',()=>{
  render(<ClinicPage/>)
  fireEvent.change(screen.getByRole('combobox'),{target:{value:'c'}})
  fireEvent.click(screen.getByText('운영 설정'))
  expect(screen.queryByLabelText('월 시작 시각')).toBeNull()
  expect(screen.queryByText('공통 시간표')).toBeNull()
  fireEvent.click(screen.getByRole('button',{name:'수 운영'}))
  fireEvent.click(screen.getByRole('button',{name:'시간표 저장'}))
  expect(save.mock.calls[0][0].class_id).toBe('c')
  expect(save.mock.calls[0][0].slots).toHaveLength(7)
})

it('운영하는 요일만 시간을 입력하고 잘못된 시간은 저장하지 않는다',()=>{
  render(<ClinicPage/>)
  fireEvent.click(screen.getByText('운영 설정'))
  expect(screen.queryByLabelText('화 시작 시각')).toBeNull()
  fireEvent.click(screen.getByRole('button',{name:'화 운영'}))
  fireEvent.change(screen.getByLabelText('화 시작 시각'),{target:{value:'21:00'}})
  expect(screen.getByRole('alert').textContent).toContain('화요일')
  expect((screen.getByRole('button',{name:'시간표 저장'}) as HTMLButtonElement).disabled).toBe(true)
  fireEvent.click(screen.getByRole('button',{name:'화 운영'}))
  expect(screen.queryByRole('alert')).toBeNull()
})

it('명단에서 한 학생의 배정만 열고 예외 출석은 변경한 학생만 저장한다',()=>{
  render(<ClinicPage/>)
  fireEvent.click(screen.getByRole('button',{name:'학생1 배정 변경'}))
  expect(screen.getByRole('button',{name:'학생1 월요일 해제'})).toBeTruthy()
  fireEvent.click(screen.getByRole('button',{name:'창 닫기'}))
  fireEvent.change(screen.getByLabelText('반 선택'),{target:{value:'a'}})
  fireEvent.click(screen.getByText('출석 관리'))
  expect(screen.getByText('QR 15:20')).toBeTruthy()
  expect(screen.getByText(/확인 필요/)).toBeTruthy()
  fireEvent.click(screen.getByRole('button',{name:'학생0 출석'}))
  fireEvent.click(screen.getByText('1명 변경 저장'))
  expect(save.mock.calls[0][0].records).toEqual([{student_id:'a',status:'present'}])
})
