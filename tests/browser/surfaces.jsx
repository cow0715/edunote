import { createRoot } from 'react-dom/client'
import { useState } from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { QuestionCard } from '@/components/exam-bank/question-list'
import { WeeklyNavigation } from '@/components/course/weekly-navigation'
import { PortalAttendance } from '@/app/share/[token]/portal-cards'
import { WordPractice } from '@/app/share/[token]/tabs/word-practice'
import { WorkflowSheet } from '@/components/ui/workflow-sheet'
import { NativeSelect } from '@/components/ui/native-select'
import { Toaster } from '@/components/ui/sonner'
import { confirmAction } from '@/components/ui/confirm-action'
import { toast } from '@/components/ui/feedback'
import { Button } from '@/components/ui/button'
import { WeeklyCard } from '@/components/course/course-weekly-card'
import { FilterChoice } from '@/components/ui/interaction'

const weeks = [1,2,3].map(n=>({value:String(n),label:n+'주차 · 2026-12-0'+n,resources:false}))
const client = new QueryClient()
const question = {
  id:'q1', exam_bank_id:'demo', question_number:18, question_type:'purpose',
  question_text:'다음 글의 목적으로 가장 적절한 것은?', passage:'Please check the schedule before your class.',
  choices:['① 수업 일정 안내','② 신청 취소'], answer:'①', raw_text:'', explanation_solution:'수업 일정을 안내하는 글입니다.',
  exam_bank:{title:'시연용 모의고사',exam_year:2026,exam_month:9,grade:3,source:'모의고사'}
}

function Surfaces(){
  const [value,pick]=useState('1')
  const [selected,toggle]=useState(false)
  return <>
    <section className="admin-workspace grid gap-3 p-4">
      <div className="flex flex-wrap gap-3">
        <WorkflowSheet trigger="필터·정렬" title="학생 찾기" description="조건을 선택해 주세요." done="목록 보기">
          <NativeSelect aria-label="반 필터"><option>전체 반</option><option>긴 수업명이 있는 시연용 수업</option></NativeSelect>
        </WorkflowSheet>
        <FilterChoice selected={selected} onClick={()=>toggle(!selected)}>학생</FilterChoice>
      </div>
      <Toaster/>
      <Button className="min-h-11" variant="outline" onClick={async()=>{
        if(await confirmAction('시연용 확인창을 테스트할까요?'))toast.success('확인했어요')
      }}>확인창 테스트</Button>
      <QuestionCard question={question} showExamInfo selectable onEdit={()=>{}} onDelete={()=>{}} selected={selected} onToggleSelect={()=>toggle(!selected)}/>
    </section>
    <section className="learner-app">
      <div className="report-content grid gap-3">
        <WeeklyCard started={[{id:'w',class_id:'c',start_date:'2026-12-01',week_number:1}]}
          thisWeek={[]} past={[]} guardianHome overview={{attendance:[],familySheets:[]}}/>
        <WeeklyNavigation weeks={weeks} week={weeks.find(w=>w.value===value)} pick={pick} parent exam={false} attendance={()=>{}}/>
        <PortalAttendance parent data={{attendance:[]}}/>
        <WordPractice busy={false} review={{}} items={[{word:{id:'1',english_word:'learn',correct_answer:'배우다'},weekLabel:'1주차'}]}/>
      </div>
    </section>
  </>
}

createRoot(document.getElementById('root')).render(<QueryClientProvider client={client}><Surfaces/></QueryClientProvider>)
