// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import {defaults} from '@/lib/notice-center'
import {InviteManager} from '@/components/course/invite-manager'
import {RegistrationInvite,InviteDrawer} from '@/components/course/registration-invite'
import {NoticeCenter} from '@/components/course/notice-center'
import StudentsPage from '@/app/(admin)/students/page'
vi.mock('@/components/course/signup-alimtalk-actions',()=>({signupHistory:async()=>({}),courseSignupReadiness:vi.fn(),sendSelectedGuardian:vi.fn()}))
vi.mock('@/components/course/review-actions',()=>({reviewTalk:vi.fn(),reviewOptions:async()=>({categories:[],asset:null,online:false})}))
const revoke = vi.hoisted(() => vi.fn())
vi.mock('@/app/course/actions', () => ({courseAction: revoke}))
const saveStudent=vi.fn()
const createStudent=vi.fn().mockResolvedValue({id:'a'})
const params=new URLSearchParams()
const historyData:Record<string,unknown>={}
vi.mock('next/navigation',()=>({useSearchParams:()=>params,useRouter:()=>({push:vi.fn()})}))
vi.mock('@/components/course/notice-actions',()=>({planningRoster:vi.fn(async()=>[]),studentAccounts:vi.fn(),saveNotice:vi.fn(),guardianInvitePath:vi.fn(),issueStudentLink:vi.fn()}))
vi.mock('@tanstack/react-query',()=>({useQueryClient:()=>({invalidateQueries:vi.fn()}),
  useQuery:({queryKey}:{queryKey:string[]})=>queryKey[1]==='signup-history'?{data:historyData}:queryKey[1]==='family-review'?{data:[]}:({refetch:vi.fn(),data:{
  classes:[{id:'first',name:'첫 반'},{id:'second',name:'두 번째 반'}],smsEnabled:false,
  students:[
    {id:'a',name:'가상 A',classIds:['first','second'],status:'미가입',guardians:[{role:'mother',label:'어머니',linked:false}]},
    {id:'b',name:'가상 B',classIds:[],status:'미가입',guardians:[]}
  ]
}})}))
vi.mock('@/hooks/use-students', () => ({
  useStudents: () => ({ data: [
    { id: 'a', name: '가상 A', class_student: [] },
    { id: 'b', name: '가상 B', class_student: [] },
  ], isLoading: false }),
  useCreateStudent:()=>({mutateAsync:createStudent}),useUpdateStudent:()=>({mutateAsync:saveStudent}),
  useWithdrawStudent:()=>({}),useUpdateJoinedAt:()=>({}),useReenrollClassStudent:()=>({}),
  useStudentEnrollments:()=>({data:[]}),
  useDeleteStudent: () => ({ mutate: vi.fn(), isPending: false }),
  useClassStudents: () => ({ data: [] }),
}))
vi.mock('@/hooks/use-classes', () => ({ useClasses: () => ({ data: [{id:'first',name:'첫 반',learning_mode:'csat'},{id:'school',name:'수요일반',learning_mode:'legacy'}] }) }))
vi.mock('@/components/report-cards/report-card-list-dialog', () => ({ ReportCardListDialog: () => null }))
afterEach(() => { cleanup(); localStorage.clear(); params.delete('view'); params.delete('classId') })
it('offers named actions and native sortable buttons with the current direction', () => {
  render(<StudentsPage />)
  expect(screen.getByRole('button', { name: '가상 A 정보 수정' })).toBeTruthy()
  expect(screen.queryByRole('button', { name: '가상 B 삭제' })).toBeNull()
  const row=within(screen.getAllByRole('row')[2])
  expect(row.getByRole('button',{name:'리포트'})).toBeTruthy()
  expect(row.queryByRole('button',{name:'성적표'})).toBeNull()
  fireEvent.click(row.getByRole('button',{name:'연락처·상세'}))
  expect(screen.getByRole('button',{name:'성적표'})).toBeTruthy()
  fireEvent.click(screen.getByText('퇴원·삭제 관리'))
  expect(screen.getByRole('button',{name:'가상 B 삭제'})).toBeTruthy()
  fireEvent.click(screen.getByRole('button',{name:'창 닫기'}))
  expect(row.queryByRole('button',{name:'가상 B 삭제'})).toBeNull()
  const sort = screen.getByRole('button', { name: '이름' })
  expect(sort.closest('th')?.getAttribute('aria-sort')).toBe('ascending')
  fireEvent.click(sort)
  expect(sort.closest('th')?.getAttribute('aria-sort')).toBe('descending')
  expect(within(screen.getAllByRole('row')[1]).getByText('가상 B')).toBeTruthy()
})
it('names search and filter controls and restores an empty result with reset', () => {
  render(<StudentsPage />)
  fireEvent.click(screen.getByRole('button',{name:/필터·정렬/}))
  const panel=within(screen.getByRole('dialog',{name:'학생 찾기'}))
  for (const label of ['학년 필터', '반 필터', '재원 상태 필터']) expect(panel.getByLabelText(label)).toBeTruthy()
  fireEvent.click(panel.getByRole('button',{name:/명 보기/}))
  fireEvent.change(screen.getByLabelText('이름, 학교, 반, 연락처 검색'), { target: { value: '없는 학생' } })
  expect(screen.queryByText('가상 A')).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: '초기화' }))
  expect(screen.getByText('가상 A')).toBeTruthy()
})

it('shows one family per student and clears the selection when changing classes',()=>{
  params.set('view','accounts')
  const view=render(<StudentsPage/>)
  expect(screen.getByRole('button',{name:'전체 2명'})).toBeTruthy()
  expect(screen.getByText('어머니')).toBeTruthy()
  fireEvent.click(screen.getByRole('button',{name:'여러 명 선택'}))
  fireEvent.click(screen.getByLabelText('가상 A 선택'))
  expect(screen.getByRole('button',{name:'받는 사람 선택 · 2건'})).toBeTruthy()
  params.set('classId','second')
  view.rerender(<StudentsPage/>)
  expect(screen.getByRole('button',{name:'전체 1명'})).toBeTruthy()
  expect(screen.getByRole('link',{name:/알림 관리 · 발송 이력/}).getAttribute('href')).toBe('/notifications?view=history&classId=second')
  expect(screen.queryByLabelText('가상 A 선택')).toBeNull()
  expect(screen.queryByText('가상 B')).toBeNull()
})

it('shows contact details on demand without losing the selected sort',()=>{
  render(<StudentsPage/>)
  const row=within(screen.getAllByRole('row')[1])
  fireEvent.click(row.getByRole('button',{name:'연락처·상세'}))
  expect(within(screen.getByRole('dialog')).getByText('수강 이력')).toBeTruthy()
})
it('separates manual invitations and previews a rule using sample data',()=>{
  render(<NoticeCenter classId="all" classes={[]} base={defaults()} history={[]} connected={false}/>)
  expect(screen.queryByLabelText('가입 안내 받는 사람')).toBeNull()
  expect(screen.getByText('가입 현황')).toBeTruthy()
  fireEvent.click(screen.getByRole('button',{name:'발송 설정'}))
  fireEvent.click(screen.getByRole('button',{name:'조건 시뮬레이션'}))
  fireEvent.click(screen.getByRole('button',{name:/숙제 미완료/}))
  fireEvent.change(screen.getByLabelText('숙제 미완료 받는 사람'),{target:{value:'parent'}})
  fireEvent.click(screen.getByRole('button',{name:'숙제 미완료 미리보기'}))
  const dialog=within(screen.getByRole('dialog'))
  expect(dialog.getByText(/아직 마치지 않은 항목은 Day 3/)).toBeTruthy()
  expect(dialog.getByText(/보호자 ·/)).toBeTruthy()
})

it('opens the signup preview without issuing links or sending messages',async()=>{
  const actions=await import('@/components/course/notice-actions')
  params.set('view','accounts')
  render(<StudentsPage/>)
  fireEvent.click(screen.getByRole('button',{name:'가입 안내'}))
  const individual=within(screen.getByRole('dialog'))
  expect(individual.queryByRole('button',{name:/복사/})).toBeNull()
  expect(individual.getByText('2건 알림톡 보내기')).toBeTruthy()
  expect(individual.getByText('알림톡 도착')).toBeTruthy()
  const picker=individual.getByLabelText('미리 볼 사람') as HTMLSelectElement
  fireEvent.change(picker,{target:{value:picker.options[1].value}})
  expect(individual.getByText('보호자 계정 연결')).toBeTruthy()
  fireEvent.click(individual.getByRole('checkbox',{name:/어머니/}))
  expect(individual.getByText('내 수업 연결하기')).toBeTruthy()
  expect(individual.queryByRole('link')).toBeNull()
  fireEvent.click(individual.getByText('닫기'))
  fireEvent.click(screen.getByRole('button',{name:'여러 명 선택'}))
  fireEvent.click(screen.getByLabelText('가상 A 선택'))
  fireEvent.change(screen.getByLabelText('이름 검색'),{target:{value:'없는 이름'}})
  expect(screen.getByText(/목록 밖 1명/)).toBeTruthy()
  fireEvent.click(screen.getByRole('button',{name:'받는 사람 선택 · 2건'}))
  expect(screen.getByText('2건 알림톡 보내기')).toBeTruthy()
  expect(actions.issueStudentLink).not.toHaveBeenCalled()
  expect(actions.guardianInvitePath).not.toHaveBeenCalled()
})

it('counts checked contacts and blocks delivery pending approval',async()=>{
  const actions=await import('@/components/course/notice-actions')
  vi.clearAllMocks()
  const close=vi.fn()
  render(<RegistrationInvite id="a" close={close}/>)
  expect((screen.getByRole('checkbox',{name:/어머니/}) as HTMLInputElement).checked).toBe(false)
  const send=screen.getByRole('button',{name:'1건 알림톡 보내기'}) as HTMLButtonElement
  expect(send.disabled).toBe(true)
  fireEvent.click(send)
  expect(close).not.toHaveBeenCalled()
  expect(actions.guardianInvitePath).not.toHaveBeenCalled()
  expect(actions.issueStudentLink).not.toHaveBeenCalled()
})

it('opens the compact filter controls and the individual invite from the roster',()=>{
  render(<StudentsPage/>)
  const toggle=screen.getByRole('button',{name:/필터·정렬/})
  expect(toggle.getAttribute('aria-expanded')).toBe('false')
  fireEvent.click(toggle)
  expect(toggle.getAttribute('aria-expanded')).toBe('true')
  const filters=screen.getByRole('dialog',{name:'학생 찾기'})
  expect(within(filters).getByLabelText('정렬 기준')).toBeTruthy()
  fireEvent.click(within(filters).getByRole('button',{name:/명 보기/}))
  expect(toggle.getAttribute('aria-expanded')).toBe('false')
  fireEvent.click(screen.getByText(/가입 상태로 찾기/))
  fireEvent.click(screen.getByRole('button',{name:'보호자 미가입 1명'}))
  expect(screen.queryByText('가상 B')).toBeNull()
  fireEvent.click(screen.getByRole('button',{name:'가입 안내'}))
  expect(within(screen.getByRole('dialog')).getByText('카카오 가입 안내')).toBeTruthy()
})

it('separates held invitations from legacy text records without showing signup SMS settings',()=>{
  render(<NoticeCenter classId="all" classes={[]} base={defaults()} history={[
    {id:'1',classId:'',date:'2026-12-12',status:'승인 대기',kind:'invite',name:'테스트A',detail:'학생 가입 알림톡'},
    {id:'2',classId:'',date:'2026-12-13',status:'문자 발송 기록',kind:'sms',name:'테스트B',detail:'일반·클리닉 문자'}
  ]} connected={false}/>)
  fireEvent.click(screen.getByRole('button',{name:'발송 이력'}))
  fireEvent.click(screen.getByRole('button',{name:'보류'}))
  expect(screen.getByText('보류 · 미발송')).toBeTruthy()
  expect(screen.queryByText('일반·클리닉 문자')).toBeNull()
  fireEvent.click(screen.getByRole('button',{name:'필터 초기화'}))
  fireEvent.click(screen.getByRole('button',{name:'상세 필터'}))
  fireEvent.change(screen.getByLabelText('채널'),{target:{value:'문자'}})
  expect(screen.getByText('일반·클리닉 문자')).toBeTruthy()
  expect(screen.queryByText('보류 · 미발송')).toBeNull()
  fireEvent.click(screen.getByRole('button',{name:'메시지 관리'}))
  expect(screen.queryByRole('button',{name:'가입 문자'})).toBeNull()
})

it('groups identical rules but keeps a different recipient setting visible',async()=>{
  const {planningRoster}=await import('@/components/course/notice-actions')
  vi.mocked(planningRoster).mockResolvedValueOnce([]).mockResolvedValueOnce([{linked:false,id:'x',classIds:['a','b','c'],name:'테스트',phone:'',status:'미가입',guardians:[]}])
  const special=defaults()
  special.rules.homework.parent=true
  render(<NoticeCenter classId="all" classes={['a','b','c'].map(id=>({id,name:id}))} base={defaults()} overrides={{c:special}} history={[]} connected={false}/>)
  fireEvent.click(screen.getByRole('button',{name:'발송 설정'}))
  fireEvent.click(screen.getByRole('button',{name:'예상 일정'}))
  await screen.findByText(/조건별 알림 ·/)
  const rules=within(screen.getByText(/조건별 알림 ·/).parentElement!)
  expect(rules.getAllByText('숙제 미완료')).toHaveLength(2)
  expect(rules.getAllByText('단어 재시험')).toHaveLength(1)
  expect(screen.getByText('2개 수업')).toBeTruthy()
})

it('counts active students under the current search and toggles a quick filter',()=>{
  render(<StudentsPage/>)
  fireEvent.click(screen.getByText(/가입 상태로 찾기/))
  const toggle=screen.getByRole('button',{name:'보호자 미가입 1명'})
  fireEvent.click(toggle)
  expect(screen.queryByText('가상 B')).toBeNull()
  fireEvent.click(toggle)
  expect(screen.getByText('가상 B')).toBeTruthy()
  fireEvent.change(screen.getByLabelText('이름, 학교, 반, 연락처 검색'),{target:{value:'가상 B'}})
  expect(screen.getByRole('button',{name:'보호자 미가입 0명'})).toBeTruthy()
})

it('opens only the failed student by id and keeps the search after closing',()=>{
  render(<NoticeCenter showHistory classId="all" classes={[]} base={defaults()} history={[
    {id:'1',studentId:'a',classId:'',date:'2026-12-12',status:'failed',kind:'vocab',name:'동명이인',detail:'재시험'},
    {id:'2',studentId:'b',classId:'',date:'2026-12-13',status:'delivered',kind:'vocab',name:'동명이인',detail:'재시험'}
  ]} connected={false}/>)
  const search=screen.getByLabelText('발송 이력 검색') as HTMLInputElement
  fireEvent.change(search,{target:{value:'동명이인'}})
  expect(screen.queryByRole('button',{name:'동명이인 연락처 확인'})).toBeNull()
  const row=screen.getByRole('button',{name:/동명이인.*발송 실패/})
  fireEvent.click(row)
  expect(row.getAttribute('aria-expanded')).toBe('true')
  fireEvent.click(screen.getByRole('button',{name:'동명이인 연락처 확인'}))
  expect((screen.getByLabelText('이름 *') as HTMLInputElement).value).toBe('가상 A')
  fireEvent.click(screen.getByRole('button',{name:'닫기'}))
  expect(search.value).toBe('동명이인')
})

it('shows unsaved automation controls only after a change and restores the saved rule',()=>{
  render(<NoticeCenter classId="all" classes={[]} base={defaults()} history={[]} connected={false}/>)
  fireEvent.click(screen.getByRole('button',{name:'발송 설정'}))
  fireEvent.click(screen.getByRole('button',{name:'조건 시뮬레이션'}))
  expect(screen.queryByRole('button',{name:'설정 저장'})).toBeNull()
  fireEvent.click(screen.getByRole('button',{name:/숙제 미완료/}))
  const field=screen.getByLabelText('숙제 미완료 받는 사람') as HTMLSelectElement
  fireEvent.change(field,{target:{value:'off'}})
  expect(screen.getByRole('button',{name:'설정 저장'})).toBeTruthy()
  fireEvent.click(screen.getByRole('button',{name:'변경 취소'}))
  expect(field.value).toBe('student')
  expect(screen.queryByRole('button',{name:'설정 저장'})).toBeNull()
})

it('updates the phone in one side panel and protects unsaved changes',async()=>{
  saveStudent.mockClear()
  render(<StudentsPage/>)
  fireEvent.click(screen.getByRole('button',{name:'가상 A 정보 수정'}))
  expect(screen.getAllByRole('dialog')).toHaveLength(1)
  const phone=screen.getByLabelText('학생 연락처') as HTMLInputElement
  fireEvent.change(phone,{target:{value:'01012341234'}})
  fireEvent.click(screen.getByRole('button',{name:'취소'}))
  fireEvent.click(screen.getByRole('button',{name:'계속 수정'}))
  expect(phone.value).toBe('01012341234')
  fireEvent.click(screen.getByRole('button',{name:'변경사항 저장'}))
  await vi.waitFor(()=>expect(saveStudent).toHaveBeenCalledWith(expect.objectContaining({id:'a',phone:'01012341234'})))
  expect(screen.queryByRole('dialog')).toBeNull()
})

it('registers with only a name from a single panel without an invitation',async()=>{
  createStudent.mockClear()
  render(<StudentsPage/>)
  expect(screen.queryByText(/일괄 등록/)).toBeNull()
  fireEvent.click(screen.getByRole('button',{name:'학생 등록'}))
  const panel=within(screen.getByRole('dialog'))
  expect(panel.queryByLabelText('수강 시작일')).toBeNull()
  expect(panel.queryByText('등록 후 카카오 가입 안내 열기')).toBeNull()
  fireEvent.change(panel.getByLabelText('이름 *'),{target:{value:'신규 학생'}})
  expect((panel.getByRole('button',{name:'등록 후 알림톡 보내기'}) as HTMLButtonElement).disabled).toBe(true)
  fireEvent.click(panel.getByRole('button',{name:'학생 등록만'}))
  await vi.waitFor(()=>expect(createStudent).toHaveBeenCalledWith(expect.objectContaining({name:'신규 학생',class_id:undefined,joined_at:undefined})))
  expect(screen.queryByRole('dialog')).toBeNull()
})
it('opens the recipient review after registering with a class',async()=>{
  render(<StudentsPage/>)
  fireEvent.click(screen.getByRole('button',{name:'학생 등록'}))
  const panel=within(screen.getByRole('dialog'))
  fireEvent.change(panel.getByLabelText('수강 반'),{target:{value:'first'}})
  fireEvent.change(panel.getByLabelText('이름 *'),{target:{value:'신규 학생'}})
  fireEvent.click(panel.getByRole('button',{name:'등록 후 알림톡 보내기'}))
  expect(await screen.findByText('학생 등록 완료 · 가입 안내')).toBeTruthy()
})
it('returns to unassigned, disables invite and protects an unfinished registration',()=>{
  render(<StudentsPage/>)
  fireEvent.click(screen.getByRole('button',{name:'학생 등록'}))
  const panel=within(screen.getByRole('dialog'))
  const group=panel.getByLabelText('수강 반')
  fireEvent.change(group,{target:{value:'school'}})
  expect(panel.queryByText('등록 후 카카오 가입 안내 열기')).toBeNull()
  fireEvent.change(group,{target:{value:'first'}})
  expect(panel.getByLabelText('수강 시작일')).toBeTruthy()
  const invite=panel.getByRole('button',{name:'등록 후 알림톡 보내기'}) as HTMLButtonElement
  expect(invite.disabled).toBe(false)
  fireEvent.change(group,{target:{value:''}})
  expect(panel.queryByText('등록 후 카카오 가입 안내 열기')).toBeNull()
  fireEvent.change(panel.getByLabelText('이름 *'),{target:{value:'임시'}})
  expect(invite.disabled).toBe(true)
  fireEvent.keyDown(screen.getByRole('dialog'),{key:'Escape'})
  fireEvent.click(panel.getByRole('button',{name:'변경사항 버리기'}))
  expect(screen.queryByRole('dialog')).toBeNull()
})

it('shows all unregistered contacts without a hold list',()=>{
  render(<InviteManager classId="all" classes={[{id:'c',name:'테스트반'}]} students={[
    {id:'a',name:'가상',classIds:['c'],guardians:[{label:'어머니',phone:'010-****-1111',role:'mother',linked:false,verified:''}],linked:false,phone:'010-****-2222',verified:'',parents:[],status:'미가입',invited:false,confirmed:false}
  ]} editMember={vi.fn()} refreshAccounts={vi.fn()}/>)
  expect(screen.queryByText(/보관 명단/)).toBeNull()
  expect(screen.getAllByText('가입 안내 미발송')).toHaveLength(2)
  fireEvent.click(screen.getByRole('button',{name:'가입 안내'}))
  const panel=within(screen.getByRole('dialog'))
  expect((panel.getByRole('checkbox',{name:/학생/}) as HTMLInputElement).checked).toBe(true)
  expect(panel.getByText('2건 알림톡 보내기')).toBeTruthy()
})

it('only offers the student signup notice to an assistant',()=>{
  render(<InviteDrawer assistant classId="c" members={[{
    id:'a',name:'가상',classIds:['c'],guardians:[{label:'어머니',phone:'010-****-1111',role:'mother',linked:false,verified:''}],linked:false,phone:'010-****-2222',verified:'',parents:[],status:'미가입',invited:false,confirmed:false
  }]} close={vi.fn()}/>)
  expect(screen.queryByRole('checkbox',{name:/어머니/})).toBeNull()
  expect(screen.getByText('1건 알림톡 보내기')).toBeTruthy()
})

it('separates recipient counts from student counts and respects individual opt-outs',()=>{
  render(<InviteDrawer classId="all" members={['a','b'].map(id=>({
    id,name:id,classIds:['c'],guardians:[{label:'어머니',phone:'010-****-1111',role:'mother',linked:false,verified:''}],linked:false,phone:'010-****-2222',verified:'',parents:[],status:'미가입',invited:false,confirmed:false
  }))} close={vi.fn()}/>)
  expect(screen.getByText('학생 2건 · 보호자 2건')).toBeTruthy()
  fireEvent.click(screen.getByRole('button',{name:'보호자만'}))
  expect(screen.getByText('학생 0건 · 보호자 2건')).toBeTruthy()
  fireEvent.click(screen.getAllByRole('checkbox',{name:/어머니/})[0])
  expect(screen.getByText('학생 0건 · 보호자 1건')).toBeTruthy()
})

it.each([true,false])('confirms only the selected student membership and preserves failed actions (linked=%s)',async linked=>{
  revoke.mockReset().mockResolvedValueOnce({ok:false,message:'가입 상태가 변경됐어요.'}).mockResolvedValueOnce({ok:true,message:'해제했어요.'})
  const label=linked?'계정 연결 해제':'미사용 초대 해제'
  const expires='2027-02-01T09:10:11Z'
  render(<InviteManager classId="all" classes={[{id:'c',name:'테스트반'}]} students={[
    {id:'a',name:'가상',classIds:['c'],guardians:[],linked,phone:'',verified:'',parents:[],status:linked?'연결 완료':'미가입',
      invited:!linked,confirmed:linked,membership:{id:'m',inviteExpires:linked?null:expires}}
  ]} editMember={vi.fn()} refreshAccounts={vi.fn()}/>)
  const trigger=screen.getByRole('button',{name:'가상 '+label})
  fireEvent.click(trigger)
  expect(screen.getByText(linked?/모든 반에서/:/기존 학생 초대 링크/)).toBeTruthy()
  fireEvent.click(screen.getByRole('button',{name:'취소'}))
  expect(revoke).not.toHaveBeenCalled()
  fireEvent.click(trigger)
  fireEvent.click(screen.getByRole('button',{name:label}))
  expect(await screen.findByText('가입 상태가 변경됐어요.')).toBeTruthy()
  const form=revoke.mock.calls[0][1] as FormData
  expect(Object.fromEntries(form)).toEqual({classId:'c',studentId:'a',membership:'m',op:'revoke',
    kind:linked?'linked':'invite',...(!linked?{inviteExpires:expires}:{})})
  fireEvent.click(screen.getByRole('button',{name:label}))
  await vi.waitFor(()=>expect(screen.queryByRole('dialog')).toBeNull())
})

it('shows request time in Korea and excludes delivered invitations without individual link copy',()=>{
  historyData['a:student']={requestedAt:'2026-12-29T16:05:00Z',label:'수신 완료',blocked:true}
  try{
    render(<InviteManager classId="all" classes={[]} students={[{
      id:'a',name:'예시',classIds:['c'],guardians:[],linked:false,phone:'010-****-2222',verified:'',parents:[],status:'미가입',invited:false,confirmed:false
    }]} editMember={vi.fn()} refreshAccounts={vi.fn()}/>)
    expect(screen.getByText('수신 완료')).toBeTruthy()
    expect(screen.getByText('최초 요청 2026-12-30 01:05')).toBeTruthy()
    fireEvent.click(screen.getByRole('button',{name:'가입 안내'}))
    const panel=within(screen.getByRole('dialog'))
    expect((panel.getByRole('checkbox') as HTMLInputElement).disabled).toBe(true)
    expect(panel.queryByText(/건 알림톡 보내기/)).toBeNull()
    expect(panel.queryByRole('button',{name:/복사/})).toBeNull()
    expect(panel.getByText(/공통 로그인 주소/)).toBeTruthy()
  }finally{delete historyData['a:student']}
})

it('copies only the two public login addresses from the account toolbar',async()=>{
  const writeText=vi.fn().mockResolvedValue(undefined)
  const original=Object.getOwnPropertyDescriptor(navigator,'clipboard')
  Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText}})
  try{
    params.set('view','accounts')
    render(<StudentsPage/>)
    const trigger=screen.getByRole('button',{name:'공통 로그인 주소'})
    expect(trigger.getAttribute('aria-expanded')).toBe('false')
    fireEvent.click(trigger)
    for(const [label,host] of [['학생용','student'],['학부모용','parent']]){
      const button=screen.getByRole('button',{name:label+' 로그인 주소 복사'})
      fireEvent.click(button)
      await waitFor(()=>expect((button as HTMLButtonElement).disabled).toBe(false))
      expect(writeText).toHaveBeenLastCalledWith('https://'+host+'.chujihye.com/login')
    }
    writeText.mockRejectedValueOnce(Error('denied'))
    fireEvent.click(screen.getByRole('button',{name:'학생용 로그인 주소 복사'}))
    expect(await screen.findByText(/주소를 직접 선택/)).toBeTruthy()
    expect(screen.getByText('https://student.chujihye.com/login')).toBeTruthy()
    fireEvent.click(trigger)
    expect(screen.queryByText('https://student.chujihye.com/login')).toBeNull()
  }finally{
    if(original)Object.defineProperty(navigator,'clipboard',original)
    else Reflect.deleteProperty(navigator,'clipboard')
  }
})
