// @vitest-environment jsdom
import {afterEach,expect,it,vi} from 'vitest'
import {cleanup,fireEvent,isInaccessible,render,screen} from '@testing-library/react'
import { WeekOverview } from '@/components/course/week-overview'
import {LessonGuide} from '@/components/course/lesson-guide'

vi.mock('@/components/course/action-form',()=>({ActionForm:()=>null}))
const mutate=vi.hoisted(()=>vi.fn())
vi.mock('next/navigation',()=>({useSearchParams:()=>new URLSearchParams(window.location.search)}))
vi.mock('@/hooks/use-attendance',()=>({useSaveAttendance:()=>({mutate,reset:vi.fn()})}))
vi.mock('@/components/course/course-panel',()=>({usePanelRefresh:()=>null}))
afterEach(()=>{vi.useRealTimers();cleanup();window.history.replaceState(null,"","/");mutate.mockClear()})

it('guides a mock-only lesson through attendance, submission and closing without publishing to parents',()=>{
  vi.useFakeTimers({toFake:['Date']})
  vi.setSystemTime(new Date('2026-12-10T09:00:00+09:00'))
  const props={base:'/dashboard/c/weeks/w',classId:'c',weekId:'w',date:'2026-12-10',now:Date.parse('2026-12-10T09:00:00+09:00'),
    titles:['하프 1회'],parent:'비공개',legacyMock:[false],qr:true,paused:false,refresh:null}
  const people=Array.from({length:11},(_,i)=>({id:String(i),name:'수강생'+i,attendance:'present',note:null,homework:'',vocab:[],
    mock:[{title:'하프 1회',assigned:true,score:'12 / 24점' as string|null,retry:null,answers:[]}]}))
  const guide=(mock:string,rows=people)=><LessonGuide waiting={0} showRoster={()=>{}} {...props} rows={rows} policy={{mock,vocab:'closed',parent:'closed'}}/>
  const {rerender}=render(guide('closed',[]))
  expect(screen.getByText('반 QR 보기').getAttribute('href')).toBe('/dashboard/c?qr=1')
  people[0].attendance=''
  rerender(guide('closed'))
  expect(screen.getByText('출결 미기록 1명')).toBeTruthy()
  people[0].attendance='present'
  rerender(guide('closed'))
  expect(screen.getByText('모의고사 시작')).toBeTruthy()
  people[1].mock[0].score=null
  rerender(guide('open'))
  expect(screen.getByText(/모의고사 · 미입력 1명/)).toBeTruthy()
  people[1].attendance='absent'
  rerender(guide('open'))
  expect(screen.getByText(/대상 10명 전원 제출 완료/)).toBeTruthy()
  people[1].attendance='present'
  people[1].mock[0].score='0 / 24점'
  people[1].mock[0].assigned=false
  rerender(guide('open'))
  expect(screen.getByText('모의고사 미배정 1명')).toBeTruthy()
  people[1].mock[0].assigned=true
  rerender(guide('open'))
  expect(screen.getByText(/대상 11명 전원 제출 완료/)).toBeTruthy()
  expect(screen.getByText('남은 학습 확인')).toBeTruthy()
  rerender(guide('ended'))
  expect(screen.getByText('공개 범위 확인')).toBeTruthy()
  expect(screen.getByText(/학부모 성적 비공개/)).toBeTruthy()
})

it('keeps exam management, disclosure controls and the detail hint discoverable',()=>{
  open()
  for(const [name,tab,title] of [['모의고사 시험 관리','mock','최신'],['단어 시험 관리','vocab','단어']]){
    const link=screen.getByRole('link',{name,description:title+' 입력 가능'})
    expect(link.getAttribute('href')).toBe('/dashboard/c/weeks/w/settings?tab='+tab)
  }
  const disclosure=screen.getByRole('group',{name:'학부모 성적 공개'})
  expect(disclosure.contains(screen.getByRole('button',{name:'입력·공개 설정'}))).toBe(true)
  expect(screen.getByText(/점수를 눌러 상세 보기/)).toBeTruthy()
  const filter=screen.getByRole('button',{name:'결석 0'})
  fireEvent.click(filter)
  expect(filter.getAttribute('aria-pressed')).toBe('true')
  expect(screen.queryByText(/점수를 눌러 상세 보기/)).toBeNull()
  const restore=screen.getByRole('button',{name:'전체 보기'})
  restore.focus()
  fireEvent.click(restore)
  expect(document.activeElement).toBe(screen.getByRole('button',{name:'전체 1',pressed:true}))
  expect(screen.getByText(/점수를 눌러 상세 보기/)).toBeTruthy()
})

function open(attendance:'late'|'absent'='late',date='2026-12-10'){
  render(<WeekOverview policy={null} titles={['최신','단어']} classId="c" weekId="w" date={date} rows={[{
    id:'s',homework:'미제출',name:'학생',attendance,note:'기존 메모',
    mock:[{title:'최신',assigned:true,score:'0 / 28점',retry:{label:'오답 복습률 50%',remaining:[1]},answers:[{answer:1,selected:2,type:'요지'}]},
      {title:'이전',assigned:true,score:null,retry:null,answers:[]}],
    vocab:[{title:'단어',score:'2 / 3',state:'재시험 대상',retry:true,missed:[7],rounds:[]}]
  }]}/>)
}

it('keeps the filter help toggle focused when opening and closing the inline explanation',()=>{
  open()
  const toggle=screen.getByRole('button',{name:'필터 기준',expanded:false})
  toggle.focus()
  for(const close of ['click','Escape']){
    fireEvent.click(toggle)
    expect(toggle.getAttribute('aria-expanded')).toBe('true')
    const panel=document.getElementById(toggle.getAttribute('aria-controls')!)
    expect(panel?.textContent).toContain('미입력')
    expect(panel?.textContent).toContain('재시험')
    expect(isInaccessible(panel!)).toBe(false)
    expect(document.activeElement).toBe(toggle)

    if(close==='Escape')fireEvent.keyDown(toggle,{key:'Escape'})
    else fireEvent.click(toggle)
    expect(toggle.getAttribute('aria-expanded')).toBe('false')
    expect(!panel!.isConnected||isInaccessible(panel!)).toBe(true)
    expect(document.activeElement).toBe(toggle)
  }
})

it('describes the visible scores, retry status and attendance on the student controls',()=>{
  open()
  expect(screen.getByRole('button',{name:'학생 모의고사 상세',description:/0.*28점.*오답 복습률 50%/})).toBeTruthy()
  expect(screen.getByRole('button',{name:'학생 단어 시험 상세',description:/재시험 대상.*첫 시험 2.*3/})).toBeTruthy()
  expect(screen.getByRole('button',{name:'학생 출결 수정',description:/지각/})).toBeTruthy()
})

it('keeps one row and opens all exam attempts and vocabulary details on demand',()=>{
  open()
  expect(screen.getAllByRole('row')).toHaveLength(2)
  expect(screen.getByRole('link',{name:'학생'}).getAttribute('href')).toBe('/dashboard/c/weeks/w?student=s')
  expect(screen.queryByText('이전')).toBeNull()
  expect(screen.getByText('오답 복습률 50%')).toBeTruthy()
  const score=screen.getByRole('button',{name:'학생 모의고사 상세'})
  expect(score.textContent).toContain('0 / 28점')
  fireEvent.click(score)
  expect(screen.getByText('최초 오답 1문항')).toBeTruthy()
  expect(screen.getByText('오답 복습률 50% · 남은 오답 1번')).toBeTruthy()
  expect(screen.getByText('이전')).toBeTruthy()
  fireEvent.click(screen.getByRole('button',{name:'닫기'}))
  fireEvent.click(screen.getByRole('button',{name:'학생 단어 시험 상세'}))
  expect(screen.getByText('틀린 문항 · 7번')).toBeTruthy()
})

it('opts into an arrival notice for a missed QR and supplies the actual time',()=>{
  const today=new Date().toLocaleDateString('sv-SE',{timeZone:'Asia/Seoul'})
  open('absent',today)
  fireEvent.click(screen.getByRole('button',{name:'학생 출결 수정'}))
  fireEvent.click(screen.getByRole('button',{name:'지각'}))
  const choice=screen.getByRole('checkbox',{name:/등원 알림톡 보내기/}) as HTMLInputElement
  expect(choice.checked).toBe(false)
  fireEvent.click(choice)
  fireEvent.change(screen.getByLabelText('실제 등원 시각'),{target:{value:'00:00'}})
  expect(mutate).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button',{name:'저장 및 알림 요청'}))
  expect(mutate.mock.calls[0][0].records).toEqual([{student_id:'s',status:'late',note:'기존 메모',expected:'absent',notify:true,arrivalTime:'00:00'}])
})

it('updates only the selected student and retains the attendance note',()=>{
  open()
  fireEvent.click(screen.getByRole('button',{name:'학생 출결 수정'}))
  expect(mutate).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button',{name:'출석'}))
  expect(mutate).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button',{name:'출결 저장'}))
  expect(mutate.mock.calls[0][0]).toEqual({date:'2026-12-10',records:[{student_id:'s',status:'present',note:'기존 메모',expected:'late',notify:false}]})
})

it('filters homework and opens the correct record',()=>{
 open()
 fireEvent.click(screen.getByRole('button',{name:'숙제 제출 전·보완 1'}))
 expect(screen.getByRole('link',{name:'미제출'}).getAttribute('href')).toBe('/dashboard/c/weeks/w/records?tab=work&sheet=s')
 fireEvent.click(screen.getByRole('button',{name:'결석 0'}))
 expect(screen.queryByRole('link',{name:'학생'})).toBeNull()
})

it('explains an empty submission count when all assignees are absent',()=>{
  open('absent')
  expect(screen.getAllByText('대상 전원 결석')).toHaveLength(2)
  expect(screen.queryByText('0 / 0명')).toBeNull()
})

it('counts previous retries without marking the latest passing score as failed',()=>{
  const latest={title:'최근',score:'3 / 3',state:'통과',retry:false,missed:[],rounds:[]}
  render(<WeekOverview policy={null} titles={['모의','단어']} classId="c" weekId="w" date="2026-12-10" rows={[{
    id:'s',homework:'완료',name:'학생',attendance:'present',note:null,
    mock:[{title:'최근',assigned:true,score:'1 / 1점',retry:null,answers:[]},
      {title:'이전',assigned:true,score:'0 / 1점',retry:{label:'재시험',remaining:[1]},answers:[]}],
    vocab:[latest,{...latest,title:'이전',retry:true,state:'재시험 대상'}]
  }]}/>)
  fireEvent.click(screen.getByRole('button',{name:'재시험 1'}))
  expect(screen.getByText('통과')).toBeTruthy()
  expect(screen.getAllByText('이전 시험 재시험')).toHaveLength(1)
  expect(screen.getByText('1건')).toBeTruthy()
})

it('keeps the pending roster and returns to the last student',()=>{
  const rows=['a','b','c'].map((id,i)=>({id,name:'학생'+id,attendance:i===2?'absent':'',note:null,assignedTasks:true,homework:'미접수',
    mock:[{title:'모의',assigned:true,score:null,retry:null,answers:[]}],vocab:[]}))
  const view=<WeekOverview questions={4} policy={null} titles={['모의']} classId="c" weekId="w" date="2026-12-10" rows={rows}/>
  render(view)
  expect(screen.getByRole('link',{name:/반 전체 미답변 질문 4건/}).getAttribute('href')).toContain('records?tab=questions')
  expect(screen.getByRole('button',{name:'숙제 확인 필요 2'})).toBeTruthy()
  fireEvent.click(screen.getByRole('button',{name:'미입력 2'}))
  expect(screen.queryByRole('link',{name:'학생c'})).toBeNull()
  expect(screen.getByText('시험 상태를 눌러 상세 보기')).toBeTruthy()
  expect(screen.queryByText(/점수를 눌러/)).toBeNull()
  function follow(name:RegExp){
    window.history.replaceState(null,'',screen.getByRole('link',{name}).getAttribute('href')!)
    cleanup()
    render(view)
  }
  follow(/^학생a$/)
  expect(document.activeElement?.textContent).toContain('학생a')
  expect(screen.getByRole('link',{name:'보강 안내'}).getAttribute('href')).toBe('/dashboard/c/weeks/w/records?tab=add&makeup=a')
  follow(/다음 학생/)
  expect(screen.getByRole('link',{name:'보강 안내'}).getAttribute('href')).toBe('/dashboard/c/weeks/w/records?tab=add&makeup=b')
  expect(document.activeElement?.textContent).toContain('학생b')
  expect(screen.queryByRole('link',{name:'다음 학생'})).toBeNull()
  follow(/미입력 목록/)
  expect(document.activeElement?.textContent).toContain('학생b')
  expect(screen.queryByRole('link',{name:'학생c'})).toBeNull()
})

it('preserves former student records without sending them into active homework and retry queues',()=>{
  render(<WeekOverview policy={null} titles={[]} classId="c" weekId="w" date="2026-12-10" rows={[{
    id:'former',name:'이전',historical:true,attendance:'late',homework:'미접수',note:null,mock:[],
    vocab:[{title:'단어',score:'1 / 3',state:'재시험 대상',retry:true,missed:[1,2],rounds:[]}]
  }]}/>)
  expect(screen.getByRole('button',{name:'재시험 0'})).toBeTruthy()
  expect(screen.getByRole('button',{name:'숙제 확인 필요 0'})).toBeTruthy()
  expect(screen.queryByRole('link',{name:'미접수'})).toBeNull()
  expect(screen.getByRole('link',{name:/이전 수강생/})).toBeTruthy()
})

it('flags attendance outside the class roster without adding students to the queue',()=>{
  render(<WeekOverview unmatchedAttendance={1} policy={null} titles={[]} classId="c" weekId="w" date="2026-12-10" rows={[]}/>)
  expect(screen.getByText(/출결 1건은 집계에서 제외/)).toBeTruthy()
  expect(screen.getByRole('button',{name:'전체 0'})).toBeTruthy()
  expect(screen.queryByRole('row')).toBeNull()
  expect(screen.queryByText(/눌러 상세 보기/)).toBeNull()
  expect(screen.queryByRole('link',{name:'모의고사 등록하기'})).toBeNull()
})

it('keeps the roster available while checking mock answers and switching to vocabulary on desktop',()=>{
  vi.stubGlobal('matchMedia',vi.fn(()=>({matches:true,addEventListener:vi.fn(),removeEventListener:vi.fn()})))
  try {
    open()
    const mock=screen.getByRole('button',{name:'학생 모의고사 상세'})
    fireEvent.click(mock)
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.getByRole('complementary',{name:'학생 모의고사 채점 결과'})).toBeTruthy()
    expect(screen.getByText('②')).toBeTruthy()
    expect(screen.getByText('①')).toBeTruthy()
    expect(mock.closest('tr')?.dataset.current).toBe('true')
    const vocab=screen.getByRole('button',{name:'학생 단어 시험 상세'})
    fireEvent.click(vocab)
    expect(screen.getByText('틀린 문항 · 7번')).toBeTruthy()
    fireEvent.click(screen.getByRole('button',{name:'채점 결과 닫기'}))
    expect(document.activeElement).toBe(vocab)
    expect(mutate).not.toHaveBeenCalled()
  } finally { vi.unstubAllGlobals() }
})

it('opens only the students who still need to submit from the lesson guide',()=>{
  const rows=[{state:'pending',count:2,remaining:2,label:'2개 · 제출 전'},
    {state:'done',count:2,remaining:0,label:'2개 완료'}] as const
  render(<WeekOverview policy={null} titles={[]} classId="c" weekId="w" date="2020-01-01"
    rows={rows.map((checklist,i)=>({checklist,homework:checklist.label,id:String(i),name:'학생'+i,attendance:'present',note:null,mock:[],vocab:[]}))}/>)
  fireEvent.click(screen.getByRole('button',{name:'제출 전·보완 1명 보기'}))
  expect(screen.getByRole('heading',{name:'숙제 제출 전·보완 · 1명'})).toBeTruthy()
  expect(screen.queryByText('2개 완료')).toBeNull()
  expect(window.location.search).toBe('?filter=6')
})

it('separates student submission from staff review on a past lesson without an exam',()=>{
  const rows = [
    {state:'pending',count:2,remaining:2,label:'2개 · 제출 전'},
    {state:'partial',count:2,remaining:1,label:'1개 남음'},
    {state:'review',count:2,remaining:0,label:'선생님 확인 중'},
  ] as const
  render(<WeekOverview policy={null} titles={[]} classId="c" weekId="w" date="2020-01-01"
    rows={rows.map((checklist,i)=>({checklist,homework:checklist.label,id:String(i),name:'학생'+i,attendance:'present',note:null,mock:[],vocab:[]}))}/>)
  expect(screen.queryByText('이번 주에 볼 시험을 등록하세요')).toBeNull()
  expect(screen.getByRole('heading',{name:'숙제 확인 필요 1명'})).toBeTruthy()
  fireEvent.click(screen.getByRole('button',{name:'숙제 제출 전·보완 2'}))
  expect(screen.getByText('2개 · 제출 전')).toBeTruthy()
  expect(screen.getByText('1개 남음')).toBeTruthy()
  expect(screen.queryByText('선생님 확인 중')).toBeNull()
})
