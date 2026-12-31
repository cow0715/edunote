import { createRoot } from 'react-dom/client'
import { useState } from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { QuestionCard } from '@/components/exam-bank/question-list'
import { StudentMenu } from '@/components/course/student-menu'
import { StaffChecklistStatus } from '@/components/course/staff-checklist-status'
import { checklistStatus } from '@/components/course/checklist-status'
import { WeeklyNavigation } from '@/components/course/weekly-navigation'
import { PortalAttendance } from '@/app/share/[token]/portal-cards'
import { WordPractice } from '@/app/share/[token]/tabs/word-practice'
import { WorkflowSheet } from '@/components/ui/workflow-sheet'
import { NativeSelect } from '@/components/ui/native-select'
import { Toaster } from '@/components/ui/sonner'
import { confirmAction } from '@/components/ui/confirm-action'
import { toast } from '@/components/ui/feedback'
import { Button } from '@/components/ui/button'
import { WeekJump } from '@/components/course/week-jump'
import { CourseBoard } from '@/components/course/course-board'
import { PortalPreview } from '@/components/course/portal-preview'
import { mockWorkRow, WeeklyCard, TaskLink } from '@/components/course/course-weekly-card'
import { FilterChoice } from '@/components/ui/interaction'

const weeks = [1,2,3].map(n=>({value:String(n),label:n+'주차 · 2026-12-0'+n,resources:false}))
function PolicyChecks(){
  const [role,setRole]=useState('student')
  const row=mockWorkRow({exam:{id:'mock',title:'12월 모의고사'},weekId:'w',attempted:true,
    grade:{score:9,total:28,wrong:Array(19)},left:8,roundCount:1,own:true,studentHome:true,overview:true,href:'/course/task/omr/mock'})
  const board=<CourseBoard key={role} resources onBack={()=>{}} guardianToken={role==='parent'?'child':undefined}/>
  return <>
    <div className="learner-app mx-auto grid max-w-[430px] gap-3 p-4">
      <Button className="min-h-11" onClick={()=>setRole(role==='student'?'parent':'preview')}>역할 전환</Button>
      {role==='student'&&<WeeklyCard own all thisWeek={[]} past={[row]} started={[{id:'w',week_number:1,start_date:'2026-12-01'}]}/>}
    </div>
    {role==='preview'?<PortalPreview snapshot={{posts:[{id:'preview',section:'resource',title:'미리보기 자료',text:'',category:'',date:'',file:{name:'수업.pdf',type:'pdf'},linkCount:2}]}}>{board}</PortalPreview>:board}
  </>
}

function RoleChecks(){
  const receipts=[undefined,{submitted:false,completed:[],remaining:[]},
    {submitted:true,completed:['A'],remaining:['B']},{submitted:true,completed:['A','B'],remaining:[]}]
  const [index,setIndex]=useState(0)
  const receipt=receipts[index]
  const week={...weeks[2],checklist:checklistStatus(2,receipt),examStates:['단어시험 · 결과 입력 전']}
  return <main className="learner-app mx-auto grid max-w-[430px] gap-3 p-4">
    <section aria-label="강사 숙제" className="admin-workspace grid gap-3 rounded-panel bg-card p-5">
      <h2 className="font-bold">학생 숙제 제출</h2>
      <StaffChecklistStatus count={2} receipt={receipt}/>
      <Button className="min-h-11" onClick={()=>setIndex((index+1)%4)}>다음 상태</Button>
    </section>
    {[false,true].map(parent=><section key={String(parent)} aria-label={parent?'보호자 숙제':'학생 숙제'}>
      <h2 className="mb-2 font-bold">{parent?'보호자':'학생'}</h2>
      <WeeklyNavigation weeks={weeks} week={week} pick={()=>{}} exam={false} attendance={()=>{}} parent={parent}/>
    </section>)}
  </main>
}

function HomeJourney(){
  const [selected,select]=useState('2')
  const [home,setHome]=useState(true)
  const [path,navigate]=useState('')
  const [studentExam,showExam]=useState(false)
  const open=id=>{select(id);setHome(false)}
  const records=weeks.map((w,i)=>({...w,status:i===2?'present':'absent',checklist:checklistStatus(i===2?2:3),
    examStates:i===1?['모의고사 · 미응시','단어시험 · 결과 입력 전']:[]}))
  const current=records.find(w=>w.value===selected)
  const started=weeks.map((w,i)=>({id:w.value,class_id:'c',week_number:i+1,start_date:'2026-12-0'+w.value}))
  const row={id:'sheet',week:'3',name:'숙제',status:'homework',pending:true,remaining:2,homeworkProgress:'2개 · 제출 전',awaitingSubmission:true}
  const overview={attendance:[{class_id:'c',date:'2026-12-03',status:'present'}]}
  return <main className="learner-app mx-auto grid max-w-[430px] gap-4 p-4" data-screen="home">
    <div onClickCapture={e=>{
      const link=e.target.closest('a')
      if(link){e.preventDefault();navigate(link.getAttribute('href'))}
    }}>
      <WeeklyCard started={started} today="2026-12-03" homeDate="2026-12-03" overview={overview} own studentHome
        thisWeek={[{...row,body:<TaskLink task={{name:'숙제',note:row.homeworkProgress}} href="/course/task/homework/3">숙제 체크하기</TaskLink>}]} past={[]}/>
      <output className="sr-only">{path}</output>
    </div>
    {home?<WeekJump.Provider value={open}>
      <WeeklyCard started={started} today="2026-12-03" homeDate="2026-12-03" overview={overview} guardianHome
        thisWeek={[row]} past={[{...row,id:'past',week:'2',remaining:3}]}/>
    </WeekJump.Provider>:<>
      <WeeklyNavigation weeks={records} week={current} pick={select} parent={!studentExam} exam={studentExam} attendance={()=>{}}/>
      <Button className="min-h-11" onClick={()=>showExam(!studentExam)}>역할 변경</Button>
      <Button className="min-h-11" onClick={()=>{setHome(true);showExam(false)}}>홈으로</Button>
    </>}
  </main>
}

function ChecklistViews(){
  const week={...weeks[2],checklist:checklistStatus(2)}
  const nav={weeks,week,pick:()=>{},exam:false,attendance:()=>{}}
  return <main className="learner-app mx-auto grid max-w-[430px] gap-5 px-4 py-6">
    <section aria-label="학생 과제" className="grid gap-3">
      <h2 className="text-xl font-bold">학생 학습</h2>
      <StudentMenu view="home" homeworkId={week.value} open={()=>{}} resources questions="/questions"/>
      <WeeklyNavigation {...nav} parent={false}/>
    </section>
    <section aria-label="보호자 과제" className="grid gap-3">
      <h2 className="text-xl font-bold">학부모 주간기록</h2>
      <WeeklyNavigation {...nav} parent metrics={{weekId:week.value,vocab:{correct:0,total:5},vocabResult:'온라인 확인시험 통과 · 5 / 5'}}/>
    </section>
  </main>
}

const client = new QueryClient()
const question = {
  id:'q1', exam_bank_id:'demo', question_number:18, question_type:'purpose',
  question_text:'다음 글의 목적으로 가장 적절한 것은?', passage:'Please check the schedule before your class.',
  choices:['① 새로 변경된 수업 일정과 준비물을 확인하고 안내된 날짜까지 신청하기',
    '② an unusually long answer about the detailed schedule for next semester',
    '③ ThisUnbrokenEnglishAnswerShouldAlwaysWrapInsideTheQuestionCardAtEveryViewport',
    '④ 사전신청을완료한학생은수업시작전에새로운강의실위치를확인해주세요',
    '⑤ 방문 신청 취소'], choice_rates:[65,15,12,7,1], answer:'①', raw_text:'', explanation_solution:'수업 일정을 안내하는 글입니다.',
  exam_bank:{title:'시연용 모의고사',exam_year:2026,exam_month:9,grade:3,source:'모의고사'}
}

function Surfaces(){
  const [value,pick]=useState('1')
  const [selected,toggle]=useState(false)
  return <>
    <section className="admin-workspace grid gap-3 p-4">
      <div className="flex flex-wrap gap-3">
        <WorkflowSheet trigger="필터·정렬" title="학생 찾기" description="조건을 선택해 주세요." done="목록 보기">
          <label className="grid min-w-0 gap-2">반<NativeSelect aria-label="반 필터"><option>전체 반</option><option>긴 수업명이 있는 시연용 수업</option></NativeSelect></label>
        </WorkflowSheet>
        <FilterChoice selected={selected} onClick={()=>toggle(!selected)}>학생</FilterChoice>
      </div>
      <Toaster/>
      <Button className="min-h-11" variant="outline" onClick={async()=>{
        if(await confirmAction('시연용 확인창을 테스트할까요?'))toast.success('확인했어요')
      }}>확인창 테스트</Button>
      <div className="min-w-0 max-w-[360px]"><QuestionCard question={question} showExamInfo selectable onEdit={()=>{}} onDelete={()=>{}} selected={selected} onToggleSelect={()=>toggle(!selected)}/></div>
    </section>
    <section className="learner-app" data-screen="home">
      <div className="report-content grid gap-3 px-4">
        {[true,false].map(own=><WeeklyCard key={String(own)} own={own} studentHome={own} guardianHome={!own}
          started={[{id:'w3',class_id:'c',start_date:'2026-12-30',week_number:3}]} homeDate="2026-12-30" today="2026-12-30"
          thisWeek={[]} past={[]} overview={{attendance:[{class_id:'c',date:'2026-12-30',status:'present',scanned_at:'2026-12-30T04:40:00Z'}]}}/>)}
        <PortalAttendance parent data={{attendance:[{id:'a',date:'2026-12-30',status:'present'},{id:'b',date:'2026-12-24',status:'late'}]}}/>
        <WeeklyCard started={[{id:'w',class_id:'c',start_date:'2026-12-01',week_number:1}]}
          thisWeek={[]} past={[]} guardianHome overview={{attendance:[],familySheets:[]}}/>
        <WeeklyNavigation weeks={weeks} week={weeks.find(w=>w.value===value)} pick={pick} parent exam={false} attendance={()=>{}}/>
        <PortalAttendance parent data={{attendance:[]}}/>
        <WordPractice busy={false} review={{}} items={[{word:{id:'1',english_word:'learn',correct_answer:'배우다'},weekLabel:'1주차'}]}/>
      </div>
    </section>
  </>
}

createRoot(document.getElementById('root')).render(<QueryClientProvider client={client}>{location.hash==='#policy'?<PolicyChecks/>:location.hash==='#journey'?<HomeJourney/>:location.hash==='#roles'?<RoleChecks/>:location.hash==='#checklist'?<ChecklistViews/>:<Surfaces/>}</QueryClientProvider>)
