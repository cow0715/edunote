// @vitest-environment jsdom
import {act,cleanup,render,screen,fireEvent} from '@testing-library/react'
import {afterEach,it,expect,vi} from 'vitest'
import {Policy} from '@/components/course/weekly-controls'
const savePolicy=vi.hoisted(()=>vi.fn())
vi.mock('@/app/course/actions',()=>({courseAction:savePolicy}))
afterEach(cleanup)
const scope={classId:'c',weekId:'w'}
it('keeps the other exam and prevents automatic release on final close',()=>{
 const value={mock:'open',vocab:'ended',parent:'after'}
 render(<Policy kind="mock" scope={scope} date="2026-12-17" value={value}/>)
 fireEvent.click(screen.getByRole('button',{name:'모의고사 입력 마감하기'}))
 expect(screen.getByText(/학부모 공개 범위는 유지됩니다/)).toBeTruthy()
 const f=new FormData(screen.getByText('입력 마감 확인').closest('form')!)
 expect([f.get('mock'),f.get('vocab'),f.get('parent'),f.get('previousPolicy')]).toEqual(['ended','ended','closed',JSON.stringify(value)])
})
it('does not silently expose a previously hidden mock score',()=>{
 render(<Policy kind="mock" scope={scope} date="2026-12-17" value={null} legacyMock={[false]}/>)
 fireEvent.click(screen.getByRole('button',{name:'모의고사 입력 마감하기'}))
 expect(screen.getByText('설정 저장').closest('form')!.checkValidity()).toBe(false)
})

it('keeps visibility settings locked until the save resolves and retains edits on failure',async()=>{
 let finish!:(result:{ok:boolean;message:string})=>void
 const pending=new Promise<{ok:boolean;message:string}>(resolve=>{finish=resolve})
 savePolicy.mockReturnValueOnce(pending)
 render(<Policy scope={scope} date="2026-12-17" value={{mock:'open',vocab:'open',parent:'closed'}}/>)
 fireEvent.click(screen.getByRole('button',{name:'입력·공개 설정'}))
 const parent=screen.getByRole('combobox',{name:'학부모 성적'}) as HTMLSelectElement
 fireEvent.change(parent,{target:{value:'open'}})
 fireEvent.click(screen.getByRole('button',{name:'설정 저장'}))
 const close=screen.getByRole('button',{name:'닫기'}) as HTMLButtonElement
 expect(close.disabled).toBe(true)
 expect(parent.matches(':disabled')).toBe(true)
 expect((screen.getByRole('button',{name:'처리 중…'}) as HTMLButtonElement).disabled).toBe(true)
 fireEvent.keyDown(document,{key:'Escape'})
 expect(screen.getByRole('dialog')).toBeTruthy()
 await act(async()=>{finish({ok:false,message:'저장 실패'}); await pending})
 expect(screen.getByText('저장 실패')).toBeTruthy()
 expect(parent.value).toBe('open')
 expect(parent.matches(':disabled')).toBe(false)
 expect(close.disabled).toBe(false)
 savePolicy.mockResolvedValueOnce({ok:true,message:'저장 완료'})
 await act(async()=>{fireEvent.click(screen.getByRole('button',{name:'설정 저장'}))})
 expect(screen.queryByRole('dialog')).toBeNull()
 expect(savePolicy).toHaveBeenCalledTimes(2)
})

it('keeps saved deadlines when editing visibility',()=>{
 render(<Policy scope={scope} date="2026-12-17" value={{mock:'open',vocab:'open',parent:'closed',firstDue:'2026-12-17T20:00:00+09:00'}}/>)
 fireEvent.click(screen.getByRole('button',{name:'입력·공개 설정'}))
 expect(screen.queryByLabelText('최종 종료')).toBeNull()
 const data=new FormData(screen.getByText('설정 저장').closest('form')!)
 expect(data.get('recommendedAt')).toBe('2026-12-17T20:00')
 expect(data.has('lockAt')).toBe(false)
 expect(data.has('firstDue')).toBe(false)
})

it('does not reopen locked exams or reveal a legacy conditional release when saving',()=>{
 const value={mock:'open',vocab:'open',parent:'after',lockAt:'2026-12-17T20:00:00+09:00'}
 render(<Policy scope={scope} date="2026-12-17" now={Date.parse(value.lockAt)} value={value}/>)
 fireEvent.click(screen.getByRole('button',{name:'입력·공개 설정'}))
 const f=new FormData(screen.getByText('설정 저장').closest('form')!)
 expect([f.get('mock'),f.get('vocab'),f.get('parent')]).toEqual(['ended','ended','closed'])
 expect(f.get('recommendedAt')).toBe('')
 expect(f.has('lockAt')).toBe(false)
})
