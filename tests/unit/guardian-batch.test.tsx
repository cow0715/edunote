// @vitest-environment jsdom
import {expect,it,vi} from 'vitest'
import {fireEvent,render,screen} from '@testing-library/react'
import {guardianTargets,uniqueGuardians} from '@/lib/guardian-targets'
import {guardianContacts,type Member} from '@/lib/notice-center'
import {GuardianBatch} from '@/components/course/guardian-batch'
const send=vi.hoisted(()=>vi.fn())
vi.mock('@/components/course/signup-alimtalk-actions',()=>({sendSelectedGuardian:send}))

const students=['a','b','c','d'].map(id=>({id,mother_phone:'010-0000-1000',father_phone:id==='a'?'01000002000':null}))
const members=new Map(students.map(s=>[s.id,{id:s.id,name:s.id,classIds:['class'],status:'연결 완료',linked:s.id!=='c',
  guardians:guardianContacts(s,s.id==='d'?[{relation:'mother',roster_phone:'01000001000',kakao_phone:null}]:[])
} as Member]))
const targets=guardianTargets(students,members)
it('excludes unlinked students and linked parents, and groups sibling numbers',()=>{
  expect(targets.map(r=>r.id)).toEqual(['a','a','b'])
  expect(uniqueGuardians(targets).map(r=>r.role)).toEqual(['mother','father'])
})
it('requires explicit review and sends once per number, continuing after a failed request',async()=>{
  send.mockRejectedValueOnce(new Error()).mockResolvedValueOnce('접수 완료')
  render(<GuardianBatch targets={targets} classId="all"/>)
  fireEvent.click(screen.getByText('보호자 가입 안내 일괄 발송'))
  fireEvent.click(screen.getByText(/전체 선택/))
  fireEvent.click(screen.getByText('선택한 2건 확인'))
  expect(send).not.toHaveBeenCalled()
  fireEvent.click(screen.getByText('2건 알림톡 보내기'))
  await screen.findByText('발송 결과')
  expect(screen.getByText(/결과 확인 필요/)).toBeTruthy()
  expect(screen.getByText('접수 완료')).toBeTruthy()
  expect(send).toHaveBeenCalledTimes(2)
})
