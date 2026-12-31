// @vitest-environment jsdom
import { act, Suspense } from 'react'
import { afterEach, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { manageClassQr } from '@/components/course/class-qr-actions'
import DashboardPage from '@/app/(admin)/dashboard/page'
import ClassDetailPage from '@/app/(admin)/dashboard/[classId]/page'

const { move, remove, course } = vi.hoisted(() => ({
  move: vi.fn(),
  remove: vi.fn(),
  course: {
    id: 'class-1', name: '영어 A', start_date: '2024-06-01', end_date: '2024-07-31',
    schedule_days: ['sun'], learning_mode: 'csat',
  },
}))

vi.mock('@/app/(admin)/question-center/badge',()=>({PendingQuestions:()=>null}))
vi.mock('@/components/classes/class-form-dialog', () => ({ ClassFormDialog: () => null }))
// Next replaces these server actions with RPC references in the browser.
vi.mock('@/components/course/class-qr-actions', () => ({ manageClassQr: vi.fn(async()=>({ready:true})) }))
vi.mock('@/lib/direct-portal', () => ({ get directPortalEnabled() { return portal.enabled } }))
const portal = vi.hoisted(() => ({ enabled: false }))
vi.mock('@/app/(admin)/assistants/actions', () => ({
  loadAssistantDirectory: vi.fn(),
  manageAssistant: vi.fn(),
}))
vi.mock('@tanstack/react-query', () => ({ useQuery: ({queryKey}: {queryKey:string[]}) => ({ data: queryKey[0]==='weeks-today'?
  [{id:'today',class_id:course.id,display_label:'3주차'},{id:'old',class_id:'class-2',display_label:'4주차'}]:course }) }))
vi.mock('@/hooks/use-classes', () => ({
  useClasses: () => ({ data: [course, { ...course, id: 'class-2', name: '보관 반', archived_at: '2024-08-01' }] }),
  useClassPeriods: () => ({ data: [] }),
  useDeleteClass: () => ({}),
  useArchiveClass: () => ({}),
  useActivateClassPeriod: () => ({}),
  useCreateClassPeriod: () => ({}),
  useDeleteClassPeriod: () => ({}),
  useUpdateClassPeriod: () => ({}),
  useExtendWeeks: () => ({}),
  useSyncWeeks: () => ({}),
}))
vi.mock('@/hooks/use-weeks', () => ({
  useWeeks: () => ({ data: [
    { id: 'first', week_number: 1, start_date: '2024-06-02' },
    { id: 'second', week_number: 2, start_date: '2024-07-07' },
  ] }),
  useMoveWeekDate: () => ({ mutate: move }),
}))
vi.mock('@/hooks/use-students', () => ({
  useStudents: () => ({ data: [] }),
  useClassStudents: () => ({ data: [
    { id: 'r1', student_id: 's1', student: { name: '김하늘', share_token: 'first-token' } },
    { id: 'r2', student_id: 's2', student: { name: '정나리' } },
  ] }),
  useAddClassStudent: () => ({}),
  useRemoveClassStudent: () => ({ mutate: remove }),
}))

afterEach(() => {
  vi.useRealTimers()
  portal.enabled = false
  cleanup()
  vi.unstubAllGlobals()
  window.history.replaceState(null,"","/")
  vi.clearAllMocks()
  vi.restoreAllMocks()
})

async function showDetail(openQr=false) {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.stubGlobal('ResizeObserver',class {observe(){} disconnect(){} unobserve(){}})
  const params = Promise.resolve({ classId: course.id })
  await act(async () => {
    render(<Suspense><ClassDetailPage params={params} /></Suspense>)
  })
  if(openQr)return screen.getByRole("dialog")
  return screen.getByRole('region', { name: '수업 바로가기' })
}

it('반 화면에서 바로 출석·등록 QR을 열고 주차 선택 없이 가입을 허용한다', async () => {
  portal.enabled = true
  await showDetail()
  fireEvent.click(screen.getByRole('button', {name:'출석·등록 QR'}))
  expect(screen.getByRole('dialog', {name:/영어 A · 출석·등록 QR/})).toBeTruthy()
  expect((await screen.findByRole('switch',{name:'신규 가입 허용'},{timeout:5000})).getAttribute('aria-checked')).toBe('true')
  expect(screen.queryByLabelText(/수강 시작 주차/)).toBeNull()
})

it('이전 주차 주소도 반 QR 조회만 요청한다',async()=>{
  portal.enabled=true
  window.history.replaceState(null,'','/?qrWeek=second')
  await showDetail(true)
  await screen.findByRole('switch')
  expect(vi.mocked(manageClassQr).mock.calls[0][2].get('mode')).toBe('load')
  window.history.replaceState(null,'','/')
})

it('QR 재발급은 저장된 설정만 사용하고 취소하면 요청하지 않는다', async () => {
  portal.enabled = true
  vi.mocked(manageClassQr).mockResolvedValueOnce({ready:true,url:'demo',registrationOpen:true,starts:'18:00',ends:'20:00'})
  await showDetail()
  fireEvent.click(screen.getByRole('button', {name:'출석·등록 QR'}))
  fireEvent.click(await screen.findByText('신규 등록 및 출석 시간 설정',{},{timeout:5000}))
  fireEvent.click(screen.getByRole('switch'))
  fireEvent.change(screen.getByLabelText('수업 시작'), {target:{value:'19:00'}})
  fireEvent.click(screen.getByText('QR 재발급'))
  const rotate=screen.getByRole('button',{name:'재발급'}) as HTMLButtonElement
  const settings=new FormData(rotate.form!)
  expect(settings.get('registration')).toBeNull()
  expect(settings.get('starts')).toBeNull()
  const confirm=vi.spyOn(window,'confirm').mockReturnValue(false)
  fireEvent.click(rotate)
  expect(confirm).toHaveBeenCalledTimes(1)
  expect(manageClassQr).toHaveBeenCalledTimes(1)
})

it('검색을 지우면 현재 상태 필터를 유지하고 검색 입력에 포커스를 돌려준다', () => {
  render(<DashboardPage />)
  expect(screen.getByRole('link',{name:/영어 A.*3주차 열기/}).getAttribute('href')).toBe('/dashboard/class-1/weeks/today')
  expect(screen.queryByText('4주차 열기')).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: '보관된 반' }))
  const search = screen.getByRole('textbox', { name: '수업 검색' })
  fireEvent.change(search, { target: { value: '영어' } })
  expect(screen.getByText('검색 결과가 없어요')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: '검색어 지우기' }))
  expect(document.activeElement).toBe(search)
  expect(screen.getByRole('link', { name: '보관 반 수업 열기' }).getAttribute('href')).toBe('/dashboard/class-2')
  expect(screen.queryByRole('link', { name: '영어 A 수업 열기' })).toBeNull()
})

it('날짜가 실제 수업 링크이며 이전 달과 다음 달 버튼으로 기간 안에서만 이동한다', async () => {
  await showDetail()
  const first = screen.getByRole('link', { name: /2024년 6월 2일 .*수업 열기/ })
  expect(first.tabIndex).toBe(0)
  expect(first.getAttribute('href')).toBe('/dashboard/class-1/weeks/first')
  const prev = screen.getByRole('button', { name: '이전 달' }) as HTMLButtonElement
  const next = screen.getByRole('button', { name: '다음 달' }) as HTMLButtonElement
  expect(prev.disabled).toBe(true)
  fireEvent.click(next)
  expect(next.disabled).toBe(true)
  expect(screen.getByRole('link', { name: /7월 7일/ }).getAttribute('href')).toBe('/dashboard/class-1/weeks/second')
  fireEvent.click(prev)
  expect(screen.getByRole('link', { name: /6월 2일/ })).toBeTruthy()
})

it('드래그 없이도 날짜를 바꾸고 기간 밖이거나 겹치는 날짜로는 저장하지 않는다', async () => {
  await showDetail()
  expect(screen.queryByRole('button', { name: '수업일 변경' })).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: '일정 관리' }))
  fireEvent.click(screen.getByRole('button', { name: '수업일 변경' }))
  fireEvent.change(screen.getByLabelText('변경할 수업'), { target: { value: 'first' } })
  const date = screen.getByLabelText('새 수업일')
  const save = screen.getByRole('button', { name: '변경하기' }) as HTMLButtonElement
  for (const value of ['2024-05-31', '2024-08-01', '2024-07-07', '2024-06-02']) {
    fireEvent.change(date, { target: { value } })
    expect(save.disabled).toBe(true)
    expect(date.getAttribute('aria-invalid')).toBe('true')
  }
  fireEvent.change(date, { target: { value: '2024-06-03' } })
  expect(move).not.toHaveBeenCalled()
  fireEvent.click(save)
  expect(move).toHaveBeenCalledExactlyOnceWith({ weekId: 'first', date: '2024-06-03' }, expect.any(Object))
})

it('날짜를 끌어 놓으면 수업으로 이동하지 않고 변경 날짜 확인 후 취소할 수 있다', async () => {
  await showDetail()
  const link = screen.getByRole('link', { name: /2024년 6월 2일 .*수업 열기/ })
  const target = document.querySelector('[data-date="2024-06-03"]')
  Object.defineProperty(link, 'setPointerCapture', { value: vi.fn(), configurable: true })
  Object.defineProperty(document, 'elementFromPoint', { value: () => target, configurable: true })
  try {
    const drag = (type: string, clientX: number) => {
      const event = new MouseEvent(type, { bubbles: true, clientX })
      Object.defineProperties(event, { pointerId: { value: 1 }, isPrimary: { value: true } })
      fireEvent(link, event)
    }
    drag('pointerdown', 10)
    drag('pointermove', 100)
    drag('pointerup', 100)
    expect(fireEvent.click(link, { detail: 1 })).toBe(false)
    expect((screen.getByLabelText('새 수업일') as HTMLInputElement).value).toBe('2024-06-03')
    fireEvent.click(screen.getByRole('button', { name: '취소' }))
    expect(move).not.toHaveBeenCalled()
  } finally {
    Reflect.deleteProperty(document, 'elementFromPoint')
  }
})

it('각 학생 메뉴는 키보드로 열리며 공유 링크와 확인이 필요한 퇴원 처리를 구분한다', async () => {
  await showDetail()
  expect(screen.queryByRole('button', { name: '학생 추가' })).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: /명단 관리/ }))
  expect(screen.queryByRole('button', {name:'계정 관리'})).toBeNull()
  fireEvent.keyDown(screen.getByRole('button', { name: '김하늘 학생 관리' }), { key: 'Enter' })
  const share = await screen.findByRole('menuitem', { name: /학부모 공유 페이지/ })
  expect(share.getAttribute('href')).toBe('/share/first-token')
  fireEvent.keyDown(share, { key: 'Escape' })
  fireEvent.keyDown(screen.getByRole('button', { name: '정나리 학생 관리' }), { key: 'Enter' })
  const withdraw = await screen.findByRole('menuitem', { name: '퇴원 처리' })
  expect(screen.queryByRole('menuitem', { name: /학부모 공유 페이지/ })).toBeNull()
  fireEvent.click(withdraw)
  expect(await screen.findByRole('dialog', { name: '정나리 퇴원 처리' })).toBeTruthy()
  expect(remove).not.toHaveBeenCalled()
  fireEvent.change(screen.getByLabelText('퇴원일'), { target: { value: '2024-06-30' } })
  fireEvent.click(screen.getByRole('button', { name: '퇴원' }))
  expect(remove).toHaveBeenCalledExactlyOnceWith({ studentId: 's2', left_at: '2024-06-30' }, expect.any(Object))
})

it.each([
  ['2024-06-01T15:00:00Z', '오늘', 'first'],
  ['2024-06-02T15:00:00Z', '다음', 'second'],
  ['2024-07-07T15:00:00Z', '지난', 'second'],
])('한국 시간으로 %s에 %s 수업을 바로 연다', async (time, label, id) => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(time))
  await showDetail()
  expect(screen.getByRole('link', { name: label + ' 수업 열기' }).getAttribute('href')).toBe('/dashboard/class-1/weeks/' + id)
  expect(screen.queryByText(/단어 (CSV|인쇄)/)).toBeNull()
})
