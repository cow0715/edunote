import { createClient } from '@supabase/supabase-js'
import type { ReactNode } from 'react'
import { expect, it, vi } from 'vitest'
import { loadCourse } from '@/components/course/course-summary'
import TypePracticePage from '@/app/course/practice/type/page'
import ReviewPage from '@/app/course/review/[exam]/[seat]/page'
import StudentTaskPage from '@/app/course/task/[kind]/[id]/page'

vi.mock('server-only',()=>({}))
vi.mock('@/lib/course-access',()=>({
  enrollmentStarts:async()=>new Map([['a','2026-01-01'],['b','2026-01-01']]), canStartExam:async()=>true, activeClasses: async()=>['a','b'], studentAccount: async()=>'student',
}))
vi.mock('@/app/course/start-word-task',()=>({startWordTask:vi.fn()}))
vi.mock('@/components/course/action-form',()=>({ActionForm:({children}:{children:ReactNode})=>children}))
vi.mock('@/components/course/package-review',()=>({PackageReview:()=>null}))
vi.mock('@/lib/supabase/service',()=>({createServiceClient:()=>db}))

const exam = '00000000-0000-0000-0000-000000000001'
const weeks = ['a','b'].map(id=>({id:'week-'+id,class_id:id,week_number:1,start_date:'2026-01-01'}))
const keys = [exam,'exam-b']
const attempts = keys.map(exam_id=>({student_id:'student',exam_id,answers:[2,2,2],retry_rounds:[]}))
const rows:Record<string,Record<string,unknown>[]> = {
  class:['a','b'].map(id=>({id,teacher_id:'teacher-'+id,class_type:'regular'})),
  class_period:[], course_activity:[], week:weeks, course_attempt:attempts,
  course_exam_recipient:keys.map(exam_id=>({exam_id,student_id:'student'})),
  course_exam:keys.map((id,i)=>({
    id, title:'주간 시험', week:weeks[i], week_id:weeks[i].id, course_attempt:[attempts[i]],
    results_public:true, package_name:'paper', package_review:{items:[1,2,3].map(seat=>({seat,layout:[]}))},
    items:[
      {type:'예전 이름',tagId:i?'order-b':'order-a',answer:1,points:2},
      {type:'순서',answer:1,points:2},
      {type:'듣기',tagId:'listen-a',answer:1,points:2},
    ],
  })),
  concept_category:[
    {id:'read-a',name:'독해',teacher_id:'teacher-a',concept_tag:[{id:'order-a',name:'순서',course_code:'order'}]},
    {id:'hear-a',name:'듣기',teacher_id:'teacher-a',concept_tag:[{id:'listen-a',name:'순서',course_code:null}]},
    {id:'read-b',name:'논리',teacher_id:'teacher-b',concept_tag:[{id:'order-b',name:'전개 순서',course_code:'order'}]},
  ].map(row=>({...row,exam_scope:'csat'})),
}

// Run the actual catalog loader and server pages against read-only fixtures.
const db = createClient('http://localhost:54321','test-key',{global:{fetch:async(input,options)=>{
  const url = new URL(String(input))
  const table = url.pathname.split('/').at(-1)!
  const matches = rows[table].filter(row=>Array.from(url.searchParams).every(([key,value])=>{
    if (['select','order','or'].includes(key)) return true
    if (key==='week.class_id') return value==='in.(a,b)'
    if (key==='week.start_date') return value.startsWith('lte.')
    if (key.endsWith('.student_id')) return value==='eq.student'
    if (key.startsWith('concept_tag.')) return value==='eq.'+row[key.split('.')[1]]
    if (value.startsWith('in.(')) return value.slice(4,-1).split(',').includes(String(row[key]))
    return value==='eq.'+row[key]
  }))
  const single = new Headers(options?.headers).get('accept')?.includes('vnd.pgrst.object')
  return Response.json(single ? matches[0] : matches)
}}})

it.each([false,true])('학생과 학부모는 수강반 강사별 최신 분류로 저장된 문항과 예전 문자열 문항을 함께 본다 (학부모 %s)',async parent=>{
  const course = await loadCourse('student',undefined,parent)
  expect(course?.own).toBe(!parent)
  expect(course?.exams[0].items).toMatchObject([
    {type:'순서',tagId:'order-a',categoryName:'독해'},
    {type:'순서',tagId:'order-a',categoryName:'독해'},
    {type:'순서',tagId:'listen-a',categoryName:'듣기'},
  ])
  expect(course?.exams[1].items).toMatchObject([
    {type:'전개 순서',tagId:'order-b',categoryName:'논리'},
    {type:'전개 순서',tagId:'order-b',categoryName:'논리'},
    {type:'듣기',categoryName:'미분류'},
  ])
  expect(course?.exams[1].items[2].tagId).toBeUndefined()
})

it('기간별 유형 복습은 같은 이름의 다른 강사·영역 문제를 섞지 않는다',async()=>{
  const view = await TypePracticePage({searchParams:Promise.resolve({tagId:'order-a'})})
  expect(view.props.questions).toMatchObject([{id:exam+'-1',typeName:'순서'},{id:exam+'-2',typeName:'순서'}])
  await expect(TypePracticePage({searchParams:Promise.resolve({type:'순서'})})).rejects.toThrow(/404/)
  const older = await TypePracticePage({searchParams:Promise.resolve({type:'전개 순서'})})
  expect(older.props.questions).toMatchObject([{id:'exam-b-1'},{id:'exam-b-2'}])
})

it('해설과 한 시험의 유형별 복습에 같은 최신 명칭과 ID를 적용한다',async()=>{
  const params = Promise.resolve({exam,seat:'1'})
  const review = await ReviewPage({params})
  expect(review.props.question.typeName).toBe('순서')
  const practice = await ReviewPage({params,searchParams:Promise.resolve({practice:'type'})})
  expect(practice.props.wrong).toMatchObject([{number:1,tagId:'order-a'},{number:2,tagId:'order-a'}])
})

it('남은 오답 복습은 최초 응시의 유형 이름이 바뀌어도 현재 설정을 표시한다',async()=>{
  const screen = await StudentTaskPage({params:Promise.resolve({kind:'omr',id:exam})})
  expect(screen.props.examId).toBe(exam)
  expect(screen.props.wrong[0]).toMatchObject({number:1,type:'순서',tagId:'order-a'})
})

it('shows only explicitly granted prior work to students, independently of past attempts and parent reports',async()=>{
  const prior={id:'prior',class_id:'a',week_number:0,start_date:'2025-12-25'}
  const grant={week_id:prior.id,student_id:'student',mock:false,vocab:false,material:true}
  rows.course_week_extra=[grant]
  rows.week.push(prior)
  rows.course_exam.push({...rows.course_exam[0],id:'past',week_id:prior.id,week:prior})
  rows.course_exam_recipient.push({exam_id:'past',student_id:'student'})
  rows.course_attempt.push({...attempts[0],exam_id:'past'})
  rows.course_activity.push(...['material','question','homework'].map(kind=>({week_id:prior.id,kind})))
  try {
    const student=await loadCourse('student')
    expect(student?.weekIds).toContain('prior')
    expect(student?.activities.map(a=>a.kind)).toEqual(['material'])
    expect(student?.exams.map(e=>e.id)).not.toContain('past')
    expect(student?.vocabWeeks.has('prior')).toBe(false)
    expect((await loadCourse('student',undefined,true))?.weekIds).not.toContain('prior')
    grant.material=false
    grant.mock=true
    const mock=await loadCourse('student')
    expect(mock?.exams.map(e=>e.id)).toContain('past')
    expect(mock?.activities).toEqual([])
    grant.mock=false
    expect((await loadCourse('student'))?.weekIds).not.toContain('prior')
  } finally {
    rows.week.pop()
    rows.course_exam.pop()
    rows.course_exam_recipient.pop()
    rows.course_attempt.pop()
    rows.course_activity.splice(-3)
    delete rows.course_week_extra
  }
})
