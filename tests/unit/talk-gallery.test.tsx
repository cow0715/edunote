// @vitest-environment jsdom
import {afterEach,it,expect,vi} from 'vitest'
import {cleanup,render,screen,fireEvent,waitFor} from '@testing-library/react'
import {NoticeCenter} from '@/components/course/notice-center'
import {copyFor,type Version} from '@/lib/talk-review'
import {defaults} from '@/lib/notice-center'
vi.mock('next/navigation',()=>({useRouter:()=>({refresh:vi.fn()})}))
afterEach(cleanup)
vi.mock('@/components/course/notice-actions',()=>({setNoticePaused:vi.fn(),videoExamples:async()=>[{id:'1',label:'수능반 1주차',url:'https://www.youtube.com/watch?v=abcdefghijk'}],planningRoster:async()=>[{id:'s',name:'가상학생',classIds:['a'],guardians:[],phone:'미등록',status:'미가입'}]}))
vi.mock('@/components/course/review-actions',()=>({reviewOptions:async()=>({categories:[],asset:null,online:false})}))
it('shows the parent picker only on report request and cancels inline edits',async()=>{
  render(<NoticeCenter classes={[]} classId="all" base={defaults()} history={[]} connected={false} reportStudents={[{id:'abc',name:'테스트'}]}/>)
  const click=(name:string)=>fireEvent.click(screen.getByRole('button',{name}))
  click('메시지 관리')
  click('단어 재시험 초안')
  click('학부모용')
  expect(screen.getByText('보호자 · 주간기록 · 단어시험 기록')).toBeTruthy()
  expect(screen.queryByLabelText('학부모 리포트 대상')).toBeNull()
  click('자녀 시험 기록 보기')
  fireEvent.change(screen.getByLabelText('학부모 리포트 대상'),{target:{value:'abc'}})
  expect(screen.getByText(/학부모 리포트 열기/).getAttribute('href')).toContain('student=abc&notice=vocab')
  click('닫기')
  click('문구 수정')
  fireEvent.change(screen.getByLabelText('템플릿 유형'),{target:{value:'image'}})
  const file=screen.getByLabelText('알림톡 이미지')
  fireEvent.change(file,{target:{files:[new File(['bad'],'test.txt',{type:'text/plain'})]}})
  expect(screen.getByRole('alert').textContent).toContain('JPG')
  fireEvent.change(screen.getByRole('textbox',{name:'알림톡 문구 초안'}),{target:{value:'수정한 본문'}})
  expect(screen.getAllByText('수정한 본문').length).toBeGreaterThan(0)
  click('취소')
  expect(screen.queryByText('수정한 본문')).toBeNull()
  click('검수 관리')
  expect(await screen.findByLabelText(/카테고리/)).toBeTruthy()
})

it('shows forecast without dispatching, then validates a wrong variable in the editor',async()=>{
  render(<NoticeCenter classes={[{id:'a',name:'수능반'}]} classId="all" base={defaults()} history={[]} connected={false}/>)
  const click=(name:string)=>fireEvent.click(screen.getByRole('button',{name}))
  click('발송 설정')
  click('예상 일정')
  expect(await screen.findByText('가상학생')).toBeTruthy()
  expect(screen.getByText(/실제로 예약되지는 않아요/)).toBeTruthy()
  click('메시지 관리')
  click('단어 재시험 초안')
  click('문구 수정')
  fireEvent.change(screen.getByRole('textbox',{name:'알림톡 문구 초안'}),{target:{value:'#{알수없음}'}})
  expect(screen.getByText(/지원하지 않는 변수/)).toBeTruthy()
})

it('inserts fields at the cursor and previews custom, automatic and removed buttons',()=>{
  render(<NoticeCenter classes={[]} classId="all" base={defaults()} history={[]} connected={false}/>)
  const click=(name:string)=>fireEvent.click(screen.getByRole('button',{name}))
  click('메시지 관리')
  click('단어 재시험 초안')
  click('문구 수정')
  const body=screen.getByLabelText('알림톡 문구 초안') as HTMLTextAreaElement
  fireEvent.change(body,{target:{value:'이번 주차'}})
  body.setSelectionRange(3,3)
  click('시험명 추가')
  expect(body.value).toBe('이번 #{시험명}주차')
  const mode=screen.getByLabelText('연결 화면')
  fireEvent.change(mode,{target:{value:'url'}})
  fireEvent.change(screen.getByLabelText('버튼 연결 주소'),{target:{value:'https://example.com/test'}})
  const link=()=>screen.getByRole('link',{name:'단어 재시험 응시하기'})
  expect(link().getAttribute('href')).toBe('https://example.com/test')
  fireEvent.change(mode,{target:{value:'auto'}})
  expect(link().getAttribute('href')).toContain('/course?notice=vocab')
  fireEvent.change(mode,{target:{value:'none'}})
  expect(screen.queryByLabelText('버튼 이름')).toBeNull()
  expect(screen.getByLabelText('단어 재시험 기한')).toBeTruthy()
})

it('shows a video preview without changing the template to a fixed video',async()=>{
  render(<NoticeCenter classes={[]} classId="all" base={defaults()} history={[]} connected={false}/>)
  const click=(name:string)=>fireEvent.click(screen.getByRole('button',{name}))
  click('메시지 관리')
  click('보강 영상 초안')
  click('문구 수정')
  expect((screen.getByLabelText('연결 화면') as HTMLSelectElement).value).toBe('video')
  click('등록한 영상 미리보기')
  fireEvent.change(await screen.findByLabelText('미리 볼 영상'),{target:{value:'1'}})
  expect(screen.getByText('유튜브 열기 ↗').getAttribute('href')).toBe('https://www.youtube.com/watch?v=abcdefghijk')
})

it('requires confirmation for a single dispatch setting and keeps missing templates locked',async()=>{
  const {setNoticePaused}=await import('@/components/course/notice-actions')
  const confirm=vi.spyOn(window,'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true)
  try{
    render(<NoticeCenter classes={[]} classId="all" base={defaults()} history={[]} connected dispatch={{attendance:{paused:false},correction:{paused:false,unavailable:'템플릿 연결 필요'}}}/>)
    fireEvent.click(screen.getByRole('button',{name:'발송 설정'}))
    expect(screen.queryByRole('button',{name:'출결 정정 중지'})).toBeNull()
    const stop=screen.getByRole('button',{name:'등원 안내 중지'})
    fireEvent.click(stop)
    expect(setNoticePaused).not.toHaveBeenCalled()
    fireEvent.click(stop)
    await waitFor(()=>expect(setNoticePaused).toHaveBeenCalledWith('attendance',true))
  }finally{confirm.mockRestore()}
})

it('edits attendance without leaving the gallery and keeps the existing sender visible',async()=>{
  render(<NoticeCenter classes={[]} classId="all" base={defaults()} history={[]} connected canRead reviewEnabled dispatch={{attendance:{paused:false,configured:true}}}/>)
  fireEvent.click(screen.getByRole('button',{name:'메시지 관리'}))
  fireEvent.click(screen.getByRole('button',{name:/등원 안내.*기존 발송본/}))
  expect(screen.getByText('발송 가능 · 기존 발송본')).toBeTruthy()
  expect(screen.getByText('솔라피에서 기존 문구 찾기')).toBeTruthy()
  const body=screen.getByLabelText('메시지 본문')
  fireEvent.change(body,{target:{value:'#{학생명} 학생'}})
  expect(await screen.findByText(/필수 변수를 넣어 주세요/)).toBeTruthy()
  expect(screen.getByText('김민수 학생')).toBeTruthy()
  expect(screen.getByRole('button',{name:'카카오 검수 요청'}).hasAttribute('disabled')).toBe(true)
})

it.each(['invite','guardian','homework','vocab'] as const)('offers previous versions without a manual apply button for %s',key=>{
  const latest:Version={n:3,id:'T3',status:'APPROVED',copy:copyFor(defaults(),key),category:'003001',image:''}
  const live={...latest,n:2,id:'T2',copy:{...latest.copy,content:'이전 발송 문구'}}
  render(<NoticeCenter classes={[]} classId="all" base={defaults()} history={[]} connected canRead reviewEnabled
    dispatch={{[key]:{paused:true}}} reviews={{[key]:{latest,approved:latest,live:latest,history:[live]}}}/>)
  fireEvent.click(screen.getByRole('button',{name:'메시지 관리'}))
  fireEvent.click(screen.getByRole('button',{name:/승인 완료/}))
  expect(screen.getByText('발송 중지 · 적용본 v3')).toBeTruthy()
  fireEvent.click(screen.getByText('이전 승인본으로 되돌리기'))
  expect(screen.getByRole('button',{name:'v2로 되돌리기'})).toBeTruthy()
  expect(screen.queryByRole('button',{name:'발송에 적용'})).toBeNull()
})
