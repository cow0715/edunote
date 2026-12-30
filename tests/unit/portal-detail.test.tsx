// @vitest-environment jsdom
import { afterEach,expect,it } from 'vitest'
import { cleanup,fireEvent,render,screen } from '@testing-library/react'
import { getShareDesignSample } from '../fixtures/share-design-samples'
import { PortalAttendance } from '@/app/share/[token]/portal-cards'
import { WordPractice } from '@/app/share/[token]/tabs/word-practice'

afterEach(cleanup)

it('학부모가 최근 결석이 있는 달로 이동하고 같은 날의 수업과 클리닉을 구분한다',()=>{
  const data=getShareDesignSample('october')
  render(<PortalAttendance parent data={{...data,attendance:[
    {id:'1',date:'2026-10-02',class_id:'c',status:'present'},
    {id:'2',date:'2026-11-01',class_id:'c',status:'present'}
  ],clinicAttendance:[{id:'1',clinic_slot_id:'slot',date:'2026-10-02',status:'absent'}]}}/>)
  fireEvent.click(screen.getByRole('button',{name:/최근 클리닉 결석/}))
  expect(screen.getByRole('group',{name:/2026년 10월/})).toBeTruthy()
  expect(screen.getAllByText('2026-10-02')).toHaveLength(1)
  fireEvent.click(screen.getByRole('button',{name:'전체 보기'}))
  expect(screen.getAllByText('2026-10-02')).toHaveLength(2)
  const day=screen.getByRole('button',{name:/2026-10-02 · 수업 출석, 클리닉 결석/})
  fireEvent.click(day)
  expect(day.getAttribute('aria-pressed')).toBe('true')
  fireEvent.click(screen.getByRole('button',{name:'한 달 전체 보기'}))
  expect(day.getAttribute('aria-pressed')).toBe('false')
})

it('뜻을 확인한 뒤 다시 보기로 표시한 단어만 다음 회차에서 연습한다',()=>{
  const data=getShareDesignSample('october')
  const items=['cat','dog'].map((word,i)=>({
    word:{...data.vocabWords[0],id:word,english_word:word,correct_answer:i?'개':'고양이'},
    week:data.weeks[0],weekLabel:'1주차',className:'A',wrongAnswer:null
  }))
  render(<WordPractice items={items} busy={false} review={{}}/>)
  const click=(name:RegExp)=>fireEvent.click(screen.getByRole('button',{name}))
  expect(screen.getByRole('button',{name:/단어 학습 시작/}).getAttribute('data-action-style')).toBe('primary')
  click(/단어 학습 시작/)
  expect(screen.getByRole('button',{name:/뜻 확인/}).getAttribute('data-action-style')).toBe('primary')
  expect(screen.queryByText('고양이')).toBeNull()
  click(/뜻 확인/)
  expect(screen.getByText('고양이')).toBeTruthy()
  click(/다시 보기/)
  click(/뜻 확인/)
  click(/알아요/)
  click(/어려운 단어만/)
  expect(screen.getByText('cat')).toBeTruthy()
  expect(screen.getByText('암기 확인 · 0 / 1')).toBeTruthy()
})
