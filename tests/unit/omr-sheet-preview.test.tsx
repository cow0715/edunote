// @vitest-environment jsdom
import {cleanup,fireEvent,render,screen} from '@testing-library/react'
import {afterEach,expect,it,vi} from 'vitest'
import {OmrSheet} from '@/components/course/weekly-controls'

vi.mock('@/components/course/exam-key-form',()=>({}))
vi.mock('@/components/course/action-form',()=>({}))
vi.mock('@/components/grade/settings-edit-state',()=>({}))
afterEach(()=>{cleanup();vi.restoreAllMocks();vi.unstubAllGlobals()})

it.each([[12,'1~12번',60],[45,'18~45번',140]] as const)('previews the printable %i exam and handles blocked printing',(size,range,bubbles)=>{
  vi.stubGlobal('ResizeObserver',class {observe(){} disconnect(){} unobserve(){}})
  const popup=vi.spyOn(window,'open').mockReturnValue(null)
  render(<OmrSheet size={size}/>)
  fireEvent.click(screen.getByRole('button',{name:new RegExp(range)}))
  const preview=screen.getByTitle(/미리보기/).getAttribute('srcdoc')!
  expect(preview.match(/point bubble/g)).toHaveLength(bubbles)
  expect(preview).toContain(range)
  if(size===45)expect(screen.getByText(/듣기 1~17번/)).toBeTruthy()
  expect(popup).not.toHaveBeenCalled()
  fireEvent.click(screen.getByText('A4 답안지 인쇄'))
  expect(screen.getByRole('alert').textContent).toContain('팝업')
})
it('omits the OMR control for unsupported question counts',()=>{
  render(<OmrSheet size={20}/>)
  expect(screen.queryByRole('button')).toBeNull()
})
