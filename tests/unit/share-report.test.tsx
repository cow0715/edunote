// @vitest-environment jsdom
import { useMemo, useState, type ComponentProps } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { CourseTypeAnalysis, CourseWrongNote } from '@/components/course/course-type-analysis'
import { CourseRecords } from '@/components/course/course-records'
import { gradeCourseAttempt } from '@/lib/course-exam'
import { ShareReport } from '@/app/share/[token]/share-client'
import { noticeTab } from '@/lib/notice-links'
import { getShareDesignSample } from '../fixtures/share-design-samples'
import { WeekJumpButton } from '@/components/course/week-jump'
import type { TabId } from '@/app/share/[token]/share-types'

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }), useSearchParams: () => new URLSearchParams() }))
vi.mock('@/components/layout/theme-select', () => ({ ThemeSelect: () => null }))

const clients: QueryClient[] = []
beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function(){this.open=true}
  HTMLDialogElement.prototype.close = function(){this.open=false}
  vi.stubGlobal('fetch', vi.fn())
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
  Element.prototype.scrollIntoView = vi.fn()
})
afterEach(() => {
  cleanup()
  clients.splice(0).forEach((client) => client.clear())
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

type ReportProps = ComponentProps<typeof ShareReport>
function setup(overrides: Partial<ReportProps> = {}) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  clients.push(client)
  const props: ReportProps = {
    data: getShareDesignSample('october'), token: 'share-design-test', selectedPeriodId: 'october',
    onSelectPeriod: vi.fn(), onStartRetake: vi.fn(),
    historyAllData: getShareDesignSample('october'), ...overrides,
  }
  const view = render(<QueryClientProvider client={client}><ShareReport {...props} /></QueryClientProvider>)
  return { ...view, props, client }
}
function selectTab(name: string) {
  fireEvent.click(within(screen.getByRole('navigation')).getByRole('button', { name }))
}

describe('학생과 학부모 메뉴',()=>{
  it('홈과 학습에서 같은 제출 전 과제를 열고 미래 주차는 제외한다',()=>{
    setup({audience:'student',initialTab:'home',portalHome:{
      readerKey:'',allowAuto:false,secondary:null,footer:null,
      weeks:[{value:'today',label:'3주차',resources:false,checklist:{count:2,remaining:2,state:'pending',label:'2개 · 제출 전'}},
        {value:'future',label:'4주차',resources:false,upcoming:true}]}})
    expect(screen.getByRole('link',{name:'숙제'}).getAttribute('href')).toBe('/course/task/homework/today')
    selectTab('학습')
    expect(screen.getByRole('link',{name:/숙제 체크하기/}).getAttribute('href')).toBe('/course/task/homework/today')
    fireEvent.click(screen.getByRole('button',{name:'4주차'}))
    expect(screen.queryByRole('link',{name:/숙제 체크하기/})).toBeNull()
  })
  it('숙제만 있는 최신 주차를 건너뛰고 단어 0점도 성적으로 선택하며 직접 선택을 유지한다',()=>{
    const weeks=[3,2,1].map(n=>({value:String(n),label:n+'주차 · 2026-10-0'+n,resources:false}))
    const metric={correct:0,total:5,classRate:null}
    setup({audience:'student',initialTab:'score',courseExam:{weekIds:[],wrong:0},portalHome:{
      weeks,readerKey:'test',allowAuto:false,secondary:null,footer:null,
      metrics:[{weekId:'1',mock:metric},{weekId:'2',vocab:metric},{weekId:'3',homework:metric}]}})
    const week=(n:number)=>screen.getByRole('button',{name:n+'주차 · 2026-10-0'+n})
    expect(week(2).getAttribute('aria-pressed')).toBe('true')
    fireEvent.click(week(3))
    expect(week(3).getAttribute('aria-pressed')).toBe('true')
    fireEvent.click(screen.getByRole('button',{name:'최근 성적 보기'}))
    expect(week(2).getAttribute('aria-pressed')).toBe('true')
  })
  it('단어 추이에 최초 성적과 해당 주차의 마지막 통과 결과를 함께 표시한다',()=>{
    const data=getShareDesignSample('october')
    const weekId=data.weeks[0].id
    const metrics=[{weekId,vocab:{correct:0,total:5,classRate:null},vocabResult:'온라인 확인시험 통과 · 5 / 5'}]
    setup({data,audience:'student',initialTab:'analysis',courseExam:{weekIds:[weekId],wrong:0},portalHome:{
      weeks:[{value:weekId,label:'1주차',resources:false}],metrics,readerKey:'test',allowAuto:false,secondary:null,footer:null}})
    screen.getByText(/온라인 확인시험 통과 · 5 \/ 5/)
    screen.getByText('0%')
  })
  it('성적이 없는 학생은 기록에서 최근 출결을 먼저 확인하고 출결 전체를 연다',()=>{
    const data=getShareDesignSample('october')
    data.attendance=[{id:'a',class_id:'c',date:'2026-12-30',scanned_at:'2026-12-30T04:40:00Z',status:'present'}]
    setup({data,audience:'student',initialTab:'analysis',courseExam:{wrong:0,weekIds:[],hasResults:false},
      coursePanels:{analysis:<p>첫 답안 안내</p>}})
    const recent=screen.getByRole('region',{name:'최근 출결'})
    expect(recent.textContent).toContain('등원 13:40')
    expect(recent.compareDocumentPosition(screen.getByText('첫 답안 안내')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    fireEvent.click(within(recent).getByRole('button',{name:'출결 전체 보기'}))
    expect(screen.getByText('날짜별 기록')).toBeTruthy()
  })
  it('성적이 있는 학생은 기존 분석 화면을 유지한다',()=>{
    setup({audience:'student',initialTab:'analysis',courseExam:{wrong:0,weekIds:[],hasResults:true}})
    expect(screen.queryByRole('region',{name:'최근 출결'})).toBeNull()
  })
  it('학생은 전체에서 출결을 확인하고 전체로 돌아가며 질문과 자료실도 연다',()=>{
    const onResources=vi.fn()
    setup({audience:'student',initialTab:'menu',onResources,portalHome:{
      readerKey:'',allowAuto:false,secondary:null,footer:null,clinic:<button>클리닉 신청</button>
    }})
    const nav=screen.getByRole('navigation',{name:'주요 메뉴'})
    expect(within(nav).getAllByRole('button').map(b=>b.textContent)).toEqual(['홈','학습','기록','전체'])
    expect(screen.getByText('클리닉 신청')).toBeTruthy()
    expect(screen.getByRole('link',{name:'질문'}).getAttribute('href')).toBe('/course/questions')
    fireEvent.click(screen.getByRole('button',{name:'자료실'}))
    expect(onResources).toHaveBeenCalledOnce()
    fireEvent.click(screen.getByRole('button',{name:'출결'}))
    fireEvent.click(screen.getByRole('button',{name:'전체로 돌아가기'}))
    expect(screen.getByText('클리닉 신청')).toBeTruthy()
    fireEvent.click(screen.getByRole('button',{name:'시험'}))
    expect(screen.getByRole('heading',{level:1,name:'시험'})).toBeTruthy()
    fireEvent.click(screen.getByRole('button',{name:'전체로 돌아가기'}))
    expect(screen.getByText('클리닉 신청')).toBeTruthy()
  })
  it('학부모 홈에서 최초 점수와 최종 통과를 구분하고 지난 수업의 대기 상태로 이동한다',()=>{
    const data=getShareDesignSample('october')
    const weekId=data.weeks[0].id
    const metrics=[{weekId,vocab:{correct:0,total:5,classRate:null},vocabResult:'온라인 확인시험 통과 · 5 / 5'}]
    setup({data,audience:'parent',initialTab:'home',courseExam:{weekIds:[weekId],wrong:0},
      coursePanels:{home:<WeekJumpButton id="past" label="지난 수업"/>},
      portalHome:{metrics,readerKey:'',allowAuto:false,secondary:null,footer:null,
        weeks:[{value:weekId,label:'3주차',resources:false},
          {value:'past',label:'2주차',resources:false,examStates:['모의고사 · 미응시','단어시험 · 결과 입력 전']}]}})
    expect(screen.getByText(/온라인 확인시험 통과 · 5 \/ 5/)).toBeTruthy()
    expect(screen.getByText('0%')).toBeTruthy()
    fireEvent.click(screen.getByRole('button',{name:'지난 수업 기록 보기'}))
    expect(screen.getByRole('button',{name:'2주차',pressed:true})).toBeTruthy()
    expect(screen.getByText('단어시험 · 결과 입력 전')).toBeTruthy()
    expect(screen.getByText('모의고사 · 미응시')).toBeTruthy()
    selectTab('홈')
    fireEvent.click(screen.getByRole('button',{name:'주간기록 보기'}))
    expect(screen.getByRole('button',{name:'3주차',pressed:true})).toBeTruthy()
  })
  it('학부모 홈에서 주간기록과 출결로 바로 이동한다',()=>{
    setup({audience:'parent',portalHome:{readerKey:'',allowAuto:false,secondary:null,footer:null,
      weeks:[{value:'a',label:'1주차 · 2026-10-02',resources:false}]}})
    fireEvent.click(screen.getByRole('button',{name:'주간기록 보기'}))
    expect(screen.getByRole('heading',{level:1,name:'주간기록'})).toBeTruthy()
    selectTab('홈')
    fireEvent.click(screen.getByRole('button',{name:'출결 내역 보기'}))
    expect(screen.getByRole('heading',{level:1,name:'출결'})).toBeTruthy()
  })
  it('학부모에게 학생 신청과 학습 메뉴를 표시하지 않는다',()=>{
    setup({audience:'parent',portalHome:{readerKey:'',allowAuto:false,secondary:null,footer:null,clinic:<button>클리닉 신청</button>}})
    expect(within(screen.getByRole('navigation',{name:'주요 메뉴'})).getAllByRole('button').map(b=>b.textContent))
      .toEqual(['홈','주간기록','성적분석','출결'])
    expect(screen.queryByText('클리닉 신청')).toBeNull()
    expect(screen.queryByRole('link',{name:'질문'})).toBeNull()
  })
})

describe('수능반 주간 기록', () => {
  it.each(['student', 'parent'] as const)('%s의 추이에서 고른 기록만 강조하고 즉시 포커스한다', audience => {
    const data = getShareDesignSample('october')
    const metrics = data.weeks.map((week, i) => ({
      weekId: week.id, mock: {recordId: 'paper' + i, correct: 8, total: 10, classRate: null},
    }))
    setup({data, audience,
      portalHome: {metrics, readerKey:'test', allowAuto:false, secondary:null, footer:null},
      coursePanels: {score: metrics.map(({mock}) =>
        <article id={'mock-' + mock.recordId} key={mock.recordId}>{mock.recordId}</article>)},
    })
    const firstWeek = [...data.weeks].sort((a,b) => (a.start_date ?? '').localeCompare(b.start_date ?? ''))[0]
    const target = metrics.find(row => row.weekId === firstWeek.id)!.mock.recordId
    fireEvent.click(within(screen.getByRole('group', {name: '회차별 기록'})).getAllByRole('button')[0])
    expect(document.activeElement).toBe(screen.getByText(target))
    expect([...document.querySelectorAll('[data-share-arrival]')]).toEqual([screen.getByText(target)])
  })

  it.each(['parent','student'] as const)('%s가 시험 결과와 출결을 볼 때 이전 성적표의 빈 기록을 덧붙이지 않는다', audience => {
    const data = structuredClone(getShareDesignSample('october'))
    data.weekScores = []
    data.attendance = [{id:'a',class_id:data.weeks[0].class_id,date:'2026-12-14',status:'absent'}]
    setup({data,audience,initialTab:'score',courseExam:{weekIds:[data.weeks[0].id],wrong:1},
      coursePanels:{score:<p>모의고사 2차 재시험 통과</p>}})
    expect(screen.getByText(audience==='student'?'내 수업':'학부모 리포트')).toBeTruthy()
    expect(screen.getByRole('heading',{level:1,name:audience==='student'?'시험':'주간기록'})).toBeTruthy()
    expect(screen.getByText('모의고사 2차 재시험 통과')).toBeTruthy()
    expect(screen.queryByRole('heading',{name:'출결 현황'})).toBeNull()
    expect(screen.queryByText('아직 기록된 회차가 없어요.')).toBeNull()
    expect(screen.queryByText(/ 0회차$/)).toBeNull()
    fireEvent.click(screen.getByRole('button',{name:'전체 기간'}))
    expect(screen.getByRole('heading',{name:'회차별 기록'})).toBeTruthy()
  })

  it.each(['student','parent'] as const)('%s의 성적분석에서는 유형 리포트를 먼저 보여주고 역할에 맞는 메뉴만 남긴다', audience => {
    const data = getShareDesignSample('october')
    setup({data, audience, initialTab:'analysis', rates:{homework:100,vocab:80},
      courseExam:{weekIds:[data.weeks[0].id],wrong:1},
      coursePanels:{analysis:<p>유형 리포트</p>, wrongnote:<p>시험 오답</p>}})
    const report = screen.getByRole('main')
    expect(screen.getByText('유형 리포트')).toBeTruthy()
    if (audience==='parent') expect(report.firstElementChild?.textContent).toBe('유형 리포트')
    if (audience === 'student') {
      expect(screen.queryByText('기간별 학습 현황')).toBeNull()
      fireEvent.click(screen.getByRole('button', {name:'오답노트'}))
      fireEvent.click(screen.getByRole('button', {name:/돌아가기/}))
      expect(screen.getByText('유형 리포트')).toBeTruthy()
    } else {
      expect(screen.queryByRole('button', {name:'오답노트'})).toBeNull()
      expect(screen.queryByText('기간별 학습 현황')).toBeNull()
    }
  })

  it.each(['student','parent'] as const)('%s의 분석에서 학생만 선택한 유형의 실제 오답노트를 연다', audience => {
    const data = getShareDesignSample('october')
    const items = ['빈칸 추론','어법'].map(type=>({type,points:2,answer:1}))
    const results = [[2,1],[1,3],[3,3]].map((answers, i)=>({
      exam:{id:String(i), title:'모의고사 '+i, package_name:i===0?'half':null},
      items, result:gradeCourseAttempt(items,answers),
    }))
    setup({data, audience, initialTab:'analysis', courseExam:{weekIds:[data.weeks[0].id],wrong:4},
      coursePanels:{analysis:<CourseTypeAnalysis results={results} parent={audience==='parent'}/>,
        wrongnote:audience==='student'?<CourseWrongNote periodId="october" results={results}/>:null}})
    expect(screen.queryByText('모의고사 0')).toBeNull()
    if (audience === 'parent') {
      expect(screen.queryByRole('button',{name:/오답 보기/})).toBeNull()
      expect(screen.queryByRole('link',{name:/다시 풀기|연습하기/})).toBeNull()
      return
    }
    fireEvent.click(screen.getByRole('button',{name:/빈칸 추론.*오답 보기/}))
    expect(screen.getByRole('heading',{name:'빈칸 추론 오답노트'})).toBeTruthy()
    expect(screen.getByText('처음 틀린 문제 2개')).toBeTruthy()
    expect(screen.queryByRole('button',{name:'모의고사 4'})).toBeNull()
    expect(screen.getByText('모의고사 0')).toBeTruthy()
    expect(screen.queryByText('모의고사 1')).toBeNull()
    expect(screen.queryByRole('button',{name:/어법.*오답 보기/})).toBeNull()
    expect(screen.queryByRole('link',{name:/어법/})).toBeNull()
    expect(screen.getByText('내 답 3 · 정답 1')).toBeTruthy()
    const href=screen.getByRole('link',{name:/1문제 연습하기/}).getAttribute('href')
    expect(href).toBe('/course/practice/type?'+new URLSearchParams({type:'빈칸 추론',periodId:'october'}))
    expect(screen.getByRole('link',{name:/해설/}).getAttribute('href')).toBe('/course/review/0/1')
    fireEvent.click(screen.getByRole('button',{name:'전체 보기'}))
    const picker = screen.getByRole('button',{name:/^모의고사 오답노트 선택/})
    expect(screen.getByRole('button',{name:'모의고사 4'})).toBeTruthy()
    expect(screen.queryByRole('heading',{name:'모의고사 1'})).toBeNull()
    fireEvent.click(picker)
    fireEvent.click(screen.getByRole('button',{name:/모의고사 1 · 오답/}))
    fireEvent.click(screen.getByRole('button',{name:/^단어 \d+$/}))
    expect(screen.queryByRole('heading',{name:'모의고사 1'})).toBeNull()
    fireEvent.click(screen.getByRole('button',{name:'모의고사 4'}))
    expect(screen.getByRole('heading',{name:'모의고사 1'})).toBeTruthy()
    fireEvent.click(screen.getByRole('button',{name:/돌아가기/}))
    fireEvent.click(screen.getByRole('button',{name:/어법.*오답 보기/}))
    expect(screen.queryByRole('link',{name:/다시 풀기|연습하기/})).toBeNull()
    fireEvent.click(screen.getByRole('button',{name:/돌아가기/}))
    fireEvent.click(screen.getByRole('button',{name:'오답노트'}))
    expect(screen.getByRole('heading',{name:'모의고사 0'})).toBeTruthy()
    expect(screen.queryByRole('heading',{name:'모의고사 1'})).toBeNull()
  })

  it('유형별 분석에서 돌아오면 검색과 영역 펼침이 유지되고, 같은 유형 표기는 하나로 묶인다', () => {
    const data = getShareDesignSample('october')
    const results=['삽입','문장삽입','문장 삽입'].map((type,i)=>{
      const items=[{type,answer:1,points:2}]
      return {exam:{id:String(i),title:'회차'+i,package_name:'half'},items,result:gradeCourseAttempt(items,[2])}
    })
    setup({data, audience:'student', initialTab:'analysis',courseExam:{weekIds:[],wrong:3},
      coursePanels:{analysis:<CourseTypeAnalysis results={results}/>,wrongnote:<CourseWrongNote results={results}/>}})
    fireEvent.click(screen.getByRole('button',{name:'전체 유형과 영역별 정답률'}))
    fireEvent.change(screen.getByRole('searchbox'),{target:{value:'삽입'}})
    fireEvent.click(screen.getByRole('button',{name:'영역별'}))
    fireEvent.click(screen.getByRole('button',{name:/글의 흐름 0\/3/}))
    const trigger=within(screen.getByRole('list',{name:'글의 흐름 세부 유형'})).getByRole('button',{name:/문장 삽입.*오답 보기/})
    trigger.focus()
    fireEvent.click(trigger)
    expect(screen.getByText('처음 틀린 문제 3개')).toBeTruthy()
    expect(screen.getAllByRole('link',{name:/문장 삽입 해설/})).toHaveLength(3)
    fireEvent.click(screen.getByRole('button',{name:'기록으로 돌아가기'}))
    expect(document.activeElement).toBe(trigger)
    fireEvent.click(screen.getByRole('button',{name:'유형별'}))
    expect(screen.getByDisplayValue('삽입')).toBeTruthy()
  })

  it('시험 탭에서 선택한 지난 시험의 오답을 열고 이전 성적표로 돌아간다',()=>{
    const items=[{type:'순서',answer:1,points:2}]
    const results=['B','A'].map(id=>({exam:{id,title:'시험 '+id,package_name:'half'},result:gradeCourseAttempt(items,[2])}))
    setup({audience:'student',initialTab:'score',courseExam:{weekIds:[],wrong:2},coursePanels:{
      score:<CourseRecords title="모의고사" entries={results.map(({exam})=>({id:'mock-'+exam.id,label:exam.title,content:<p>성적 {exam.id}</p>}))}/>,
      wrongnote:<CourseWrongNote results={results}/>,
    }})
    fireEvent.click(screen.getByRole('button',{name:/^모의고사 선택/}))
    fireEvent.click(screen.getByRole('button',{name:'시험 A'}))
    fireEvent.click(screen.getByRole('button',{name:'오답노트'}))
    expect(screen.getByRole('heading',{name:'시험 A'})).toBeTruthy()
    fireEvent.click(screen.getByRole('button',{name:'시험으로 돌아가기'}))
    expect(screen.getByText('성적 A')).toBeTruthy()
  })

  it('학부모 날짜별 기록에서 실제 등원 시각을 한국 시간으로 표시하고 결석 정정 시 숨긴다',()=>{
    const data=structuredClone(getShareDesignSample('october'))
    data.clinicAttendance=[]
    const class_id=data.weeks[0].class_id
    data.attendance=[
      {id:'a',class_id,date:'2026-12-07',status:'late',scanned_at:'2026-12-07T09:10:00Z'},
      {id:'b',class_id,date:'2026-12-08',status:'absent',scanned_at:'2026-12-08T09:15:00Z'},
    ]
    setup({data,audience:'parent',initialTab:'attendance'})
    expect(screen.getByText('등원 18:10')).toBeTruthy()
    expect(screen.queryByText('등원 18:15')).toBeNull()
  })

  it('여러 달의 출결을 월별로 선택해도 기간 전체 횟수를 유지한다',()=>{
    const data = structuredClone(getShareDesignSample('october'))
    data.clinicAttendance = []
    data.attendance = ['2026-11-30','2026-12-07'].map(date=>({id:date,class_id:data.weeks[0].class_id,date,status:'present'}))
    setup({data,audience:'parent',initialTab:'attendance'})
    expect(screen.getByText('2026-12-07')).toBeTruthy()
    expect(screen.queryByText('2026-11-30')).toBeNull()
    fireEvent.click(screen.getByRole('button',{name:/^월별 출결 선택/}))
    fireEvent.click(screen.getByRole('button',{name:/^2026년 11월/}))
    expect(screen.getByText('2026-11-30')).toBeTruthy()
    expect(screen.getByRole('group',{name:'수업 출결 달력 · 2026년 11월'})).toBeTruthy()
    expect(screen.queryByRole('button',{name:'이전 달'})).toBeNull()
    expect(screen.getByText('누적 2회 기록')).toBeTruthy()
  })

  it('단어 오답만 있는 학생은 단어가 먼저 열리고 시험으로 돌아간다', () => {
    const data = {...getShareDesignSample('october'),vocabAnswers:[]}
    setup({data,audience:'student',initialTab:'score',courseExam:{weekIds:[],wrong:0},courseVocab:{count:2,panel:<p>단어 복습 목록</p>}})
    fireEvent.click(screen.getByRole('button',{name:'오답노트'}))
    expect(screen.getByText('단어 복습 목록')).toBeTruthy()
    expect(screen.getByRole('button',{name:/단어.*2/}).getAttribute('aria-pressed')).toBe('true')
    fireEvent.click(screen.getByRole('button',{name:'시험으로 돌아가기'}))
    expect(screen.getByRole('button',{name:'학습'}).getAttribute('aria-current')).toBe('page')
  })

  it('학생에게 숙제만 있고 시험이 없으면 시험 탭의 빈 기록 안내를 유지한다',()=>{
    const data = structuredClone(getShareDesignSample('october'))
    data.weekScores = []
    setup({data,audience:'student',initialTab:'score',rates:{homework:100,vocab:null}})
    expect(screen.getByText('아직 기록된 회차가 없어요.')).toBeTruthy()
  })

  it('학생이 결석 안내로 들어가면 기록 탭에서 출결을 확인하고 다시 열 수 있다',()=>{
    const data = structuredClone(getShareDesignSample('october'))
    data.attendance = [{id:'a',class_id:data.weeks[0].class_id,date:'2026-12-14',status:'absent'}]
    setup({data,audience:'student',initialTab:noticeTab('absent',false)})
    expect(screen.getByRole('heading',{name:'수업·클리닉 출결'})).toBeTruthy()
    expect(screen.getByText('2026-12-14')).toBeTruthy()
    expect(within(screen.getByRole('navigation')).getByRole('button',{name:'학습'}).getAttribute('aria-current')).toBe('page')
    selectTab('기록')
    fireEvent.click(screen.getByRole('button',{name:'출결'}))
    expect(screen.getByRole('heading',{name:'수업·클리닉 출결'})).toBeTruthy()
  })
})

describe('공유 리포트 실제 화면 재사용', () => {
  // 다섯 실제 탭을 연속 렌더링하는 통합 흐름은 병렬 빌드 부하도 고려한다.
  // 작은 2회차 입력을 사용하고 이 검사에만 10초를 허용한다.
  it('동일한 셸에서 다섯 실제 탭을 탐색한다', async () => {
    setup()
    expect(screen.getByText(/최근 수업 · 10월 학습 2회차/)).toBeTruthy()
    selectTab('기록')
    expect(screen.getByRole('heading', { name: '회차별 기록' })).toBeTruthy()
    expect(screen.getByText('10월 학습 2회차')).toBeTruthy()
    selectTab('분석')
    expect((await screen.findByRole('region', { name: '먼저 살펴볼 내용' }, { timeout: 5000 })).textContent).toContain('확인된 2회차 · 48문항')
    expect(screen.getByRole('button', { name: '기록 부족 8개 유형 보기' })).toBeTruthy()
    selectTab('오답')
    expect(screen.getByRole('button', { name: /^진단평가 \d+$/ })).toBeTruthy()
    expect(screen.getByRole('button', { name: /^\d+문항 다시 풀기/ })).toBeTruthy()
    selectTab('단어')
    expect(screen.getByRole('heading', { name: '단어장' })).toBeTruthy()
    selectTab('홈')
    expect(screen.getByText(/최근 수업 · 10월 학습 2회차/)).toBeTruthy()
    expect(fetch).not.toHaveBeenCalled()
  }, 10_000)

  it('분석의 실제 태그와 오답 문항을 드로어로 전달하고 닫기까지 연결한다', async () => {
    const data = getShareDesignSample('september')
    setup({ data, selectedPeriodId: 'september', initialTab: 'analysis' })
    const priorities = await screen.findByRole('list', { name: '먼저 확인할 유형의 기간 오답률 비교' }, { timeout: 5000 })
    const wrongBlank = data.studentAnswers.filter((answer) => !answer.is_correct && answer.exam_question?.exam_question_tag.some((tag) => tag.concept_tag?.id === 'share-design-blank'))
    fireEvent.click(within(priorities).getByRole('button', { name: `빈칸 오답 ${wrongBlank.length}문항 보기` }))
    expect(screen.getByRole('heading', { name: '빈칸 오답노트' })).toBeTruthy()
    expect(screen.getByText(`선택 기간 누적 · 총 ${wrongBlank.length}회 틀림`)).toBeTruthy()
    const drawer = screen.getByRole('heading', { name: '빈칸 오답노트' }).parentElement!.parentElement!.parentElement!
    expect(within(drawer).getAllByRole('article')).toHaveLength(wrongBlank.length)
    expect(drawer.textContent).toContain(wrongBlank[0].exam_question!.passage)
    expect(drawer.textContent).toContain(wrongBlank[0].exam_question!.explanation)
    fireEvent.click(within(drawer).getByRole('button', { name: '닫기' }))
    expect(screen.queryByRole('heading', { name: '빈칸 오답노트' })).toBeNull()
    expect(within(screen.getByRole('navigation')).getByRole('button', { name: '분석' }).getAttribute('aria-current')).toBe('page')
  })

  it('기간 선택 시 같은 분석 탭에서 새 기간의 모델로 다시 계산한다', async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    clients.push(client)
    const onSelectPeriod = vi.fn()
    function Subject() {
      const [period, setPeriod] = useState('september')
      const [tab, setTab] = useState<TabId>('analysis')
      const data = useMemo(() => getShareDesignSample(period), [period])
      return <ShareReport data={data} token="share-design-test" selectedPeriodId={period}
        activeTab={tab} onTabChange={setTab} onSelectPeriod={(id) => { onSelectPeriod(id); setPeriod(id ?? 'semester') }}
        onStartRetake={vi.fn()} />
    }
    render(<QueryClientProvider client={client}><Subject /></QueryClientProvider>)
    expect((await screen.findByRole('region', { name: '먼저 살펴볼 내용' }, { timeout: 5000 })).textContent).toContain('확인된 4회차 · 96문항')
    fireEvent.click(screen.getByRole('button', { name: '기간 선택: 9월 학습' }))
    const sheet = screen.getByRole('dialog', { name: '기간 선택' })
    fireEvent.click(within(sheet).getByRole('button', { name: /고2 영어 심화반 · 10월 학습/ }))
    expect(onSelectPeriod).toHaveBeenCalledWith('october')
    expect(screen.queryByRole('dialog', { name: '기간 선택' })).toBeNull()
    expect(screen.getByRole('button', { name: '기간 선택: 10월 학습' })).toBeTruthy()
    expect((await screen.findByRole('region', { name: '먼저 살펴볼 내용' }, { timeout: 5000 })).textContent).toContain('확인된 2회차 · 48문항')
    expect(screen.getByRole('button', { name: '기록 부족 8개 유형 보기' })).toBeTruthy()
    expect(within(screen.getByRole('navigation')).getByRole('button', { name: '분석' }).getAttribute('aria-current')).toBe('page')
    expect(fetch).not.toHaveBeenCalled()
  })

  it('전체 기간을 주입받은 기록 탭은 API 없이 전체 회차를 조회한다', () => {
    setup({ initialTab: 'score', historyAllData: getShareDesignSample('semester') })
    expect(screen.getByText('10월 학습 2회차')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: '전체 기간' }))
    expect(screen.getByText('전체 기간 12회차')).toBeTruthy()
    expect(screen.getByRole('button', { name: /^1회차/ })).toBeTruthy()
    expect(screen.getByRole('button', { name: /^12회차/ })).toBeTruthy()
    expect(screen.queryByText('전체 기간 기록을 불러오는 중이에요.')).toBeNull()
    expect(fetch).not.toHaveBeenCalled()
  })

  it.each(['reading', 'vocab'] as const)('전체 기록의 이전 기간 %s 오답은 해당 기간과 선택 회차를 연다', (kind) => {
    const october = getShareDesignSample('october')
    const september = getShareDesignSample('september')
    const allData = {
      ...october,
      weeks: [...september.weeks, ...october.weeks],
      weekScores: [...september.weekScores, ...october.weekScores],
      studentAnswers: [...september.studentAnswers, ...october.studentAnswers],
      vocabAnswers: [...september.vocabAnswers, ...october.vocabAnswers],
      vocabWords: [...september.vocabWords, ...october.vocabWords],
      attendance: [...september.attendance, ...october.attendance],
      clinicAttendance: [...september.clinicAttendance, ...october.clinicAttendance],
      classAverages: { ...september.classAverages, ...october.classAverages },
    }
    const targetWeek = september.weeks[2]
    const targetScoreId = september.weekScores.find((score) => score.week_id === targetWeek.id)!.id
    const readingWrong = september.studentAnswers.filter((answer) => !answer.is_correct && answer.week_score_id === targetScoreId)
    const vocabWrong = september.vocabAnswers.filter((answer) => answer.week_score_id === targetScoreId)
    const onSelectPeriod = vi.fn()
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    clients.push(client)
    function Subject() {
      const [period, setPeriod] = useState('october')
      return <ShareReport data={period === 'october' ? october : september} token="share-design-test" selectedPeriodId={period}
        initialTab="score" historyAllData={allData} onSelectPeriod={(id) => { onSelectPeriod(id); setPeriod(id ?? 'october') }}
        onStartRetake={vi.fn()} />
    }
    render(<QueryClientProvider client={client}><Subject /></QueryClientProvider>)
    fireEvent.click(screen.getByRole('button', { name: '전체 기간' }))
    const historyButton = screen.getByRole('button', { name: /^3회차/ })
    fireEvent.click(historyButton)
    const historyRow = historyButton.parentElement!
    fireEvent.click(within(historyRow).getByRole('button', {
      name: kind === 'reading' ? `오답 ${readingWrong.length}문항 보기` : `틀린 단어 ${vocabWrong.length}개`,
    }))

    expect(onSelectPeriod).toHaveBeenCalledOnce()
    expect(onSelectPeriod).toHaveBeenCalledWith('september')
    expect(screen.getByRole('button', { name: '기간 선택: 9월 학습' })).toBeTruthy()
    expect(within(screen.getByRole('navigation')).getByRole('button', { name: '오답' }).getAttribute('aria-current')).toBe('page')
    const main = screen.getByRole('main')
    expect(within(main).getByRole('button', { name: kind === 'reading' ? /^진단평가 \d+$/ : /^단어 \d+$/ }).getAttribute('aria-pressed')).toBe('true')
    const wrongWeekButton = within(main).getByRole('button', { name: /3회차/ })
    expect(wrongWeekButton.getAttribute('aria-expanded')).toBe('true')
    const wrongWeek = wrongWeekButton.closest('section')!
    if (kind === 'reading') {
      expect(within(wrongWeek).getAllByRole('article')).toHaveLength(readingWrong.length)
      expect(wrongWeek.textContent).toContain(readingWrong[0].exam_question!.explanation)
    } else {
      expect(within(wrongWeek).getByText(vocabWrong[0].test_word!)).toBeTruthy()
      expect(within(wrongWeek).getByRole('button', { name: '이 주차 단어장 전체 보기' })).toBeTruthy()
    }
    expect(fetch).not.toHaveBeenCalled()
  })

  it('기간 로딩 동안 이전 수치를 숨기고 새 데이터가 오면 선택한 탭을 유지한다', () => {
    const { rerender, props, client, container } = setup()
    selectTab('단어')
    expect(screen.getByRole('heading', { name: '단어장' })).toBeTruthy()
    rerender(<QueryClientProvider client={client}><ShareReport {...props} selectedPeriodId="september" loading /></QueryClientProvider>)
    expect(screen.getByRole('status', { name: '리포트 불러오는 중' })).toBeTruthy()
    expect(screen.queryByRole('main')).toBeNull()
    expect(screen.queryByRole('heading', { name: '단어장' })).toBeNull()
    expect(screen.queryByRole('button', { name: '기간 선택: 10월 학습' })).toBeNull()
    expect(container.textContent).toBe('')

    rerender(<QueryClientProvider client={client}><ShareReport {...props} data={getShareDesignSample('september')} selectedPeriodId="september" loading={false} /></QueryClientProvider>)
    expect(screen.queryByRole('status', { name: '리포트 불러오는 중' })).toBeNull()
    expect(screen.getByRole('button', { name: '기간 선택: 9월 학습' })).toBeTruthy()
    expect(screen.getByRole('heading', { name: '단어장' })).toBeTruthy()
    expect(within(screen.getByRole('navigation')).getByRole('button', { name: '단어' }).getAttribute('aria-current')).toBe('page')
    expect(screen.queryByText(/최근 수업 ·/)).toBeNull()
    expect(fetch).not.toHaveBeenCalled()
  })

  it('단어 오답의 재시험 시작은 실제 선택 회차를 외부 처리기에 전달한다', () => {
    const onStartRetake = vi.fn()
    const { props } = setup({ initialTab: 'wrongnote', onStartRetake })
    fireEvent.click(within(screen.getByRole('main')).getByRole('button', { name: /^단어 \d+$/ }))
    fireEvent.click(screen.getByRole('button', { name: /^재시험 보기/ }))
    expect(onStartRetake).toHaveBeenCalledWith(props.data.weeks.at(-1)!.id)
    expect(fetch).not.toHaveBeenCalled()
  })
})

describe('미응시 보관 답안 표시', () => {
  it.each([null, 0])('성적 %s: 홈·기록의 오답 진입은 실제 응시에만 표시한다', (correct) => {
    const data = structuredClone(getShareDesignSample('october'))
    data.weekScores = data.weekScores.map(score => ({...score, reading_correct:correct, vocab_correct:correct}))
    const original = structuredClone(data)
    setup({data,historyAllData:data})
    if (correct === null) expect(screen.queryByRole('button',{name:/진단평가 오답 \d+문항/})).toBeNull()
    else expect(screen.getByRole('button',{name:/진단평가 오답 \d+문항/})).toBeTruthy()
    selectTab('기록')
    if (correct === null) expect(screen.queryByRole('button',{name:/오답 \d+문항 보기/})).toBeNull()
    else expect(screen.getAllByRole('button',{name:/오답 \d+문항 보기/}).length).toBeGreaterThan(0)
    selectTab('오답')
    if (correct === null) expect(screen.queryByRole('button',{name:/\d+문항 다시 풀기/})).toBeNull()
    else expect(screen.getAllByRole('button',{name:/\d+문항 다시 풀기/}).length).toBeGreaterThan(0)
    expect(data).toEqual(original)
  })
})
