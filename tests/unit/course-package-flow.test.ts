import { retryChoices, type QuizRound } from '@/lib/course-vocab-quiz'
import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { createClient } from '@supabase/supabase-js'
import { POST } from '@/app/api/course/packages/[classId]/[weekId]/route'
import { courseAction } from '@/app/course/actions'
import ReviewPage from '@/app/course/review/[exam]/[seat]/page'
import { CourseSummary,loadCourse,weeklyModel } from '@/components/course/course-summary'

vi.mock('server-only',()=>({}))
const gradePaperAnswers=vi.hoisted(()=>vi.fn(async (rows:{number:number;student_answer:string}[])=>
  rows.map(row=>({...row,is_correct:row.student_answer!=='오답'}))))
vi.mock('@/lib/llm/vocab',async load=>({...await load<typeof import('@/lib/llm/vocab')>(),gradeVocabResponses:gradePaperAnswers}))

const auth = vi.hoisted(()=>({ teacher:true, student:'student' as string|null, classes:['class'] }))
const catalog = vi.hoisted(() => ({tags:[] as import('@/lib/course-taxonomy').CourseTag[]}))
vi.mock('@/lib/course-taxonomy-server',()=>({
  loadCourseTags:async()=>catalog.tags, loadClassTags:async()=>catalog.tags,
}))
vi.mock('@/lib/course-access',()=>({
  staffClasses:async()=>({teacher:auth.teacher,classes:auth.classes.map(id=>({id}))}),
  enrollmentStarts:async()=>new Map(auth.classes.map(id=>[id,'2020-01-01'])),canStartExam:async()=>true, activeClasses:async()=>auth.classes, studentAccount:async()=>auth.student,
}))
vi.mock('next/navigation',async load => ({...await load<typeof import('next/navigation')>(),useRouter:()=>({replace:vi.fn(),back:vi.fn()})}))
vi.mock('next/cache',()=>({revalidatePath:vi.fn()}))
const notifyHomework=vi.hoisted(()=>vi.fn().mockResolvedValue(undefined))
const notifyMock=vi.hoisted(()=>vi.fn().mockResolvedValue(undefined))
const notifyRetry = vi.hoisted(() => vi.fn().mockResolvedValue(undefined))
vi.mock('next/server',async (load) => ({
  ...await load<typeof import('next/server')>(), after: (work: () => Promise<void>) => work(),
}))
vi.mock('@/lib/course-retry-delivery',()=>({dispatchHomeworkNotice:notifyHomework,dispatchCourseRetryNotice:notifyRetry,dispatchMockNotice:notifyMock}))
vi.mock('@/lib/supabase/service',()=>({createServiceClient:()=>db}))
const tables = new Map<string, Array<Record<string,unknown>>>([['prompts',[]]])
const db = createClient('http://localhost:54321','test-key',{global:{fetch: async (input,options)=>{
  const url = new URL(String(input))
  const table = url.pathname.split('/').at(-1)!
  const rows = tables.get(table)
  if (!rows) throw new Error('Unexpected table '+table)
  if (options?.method==='POST') {
    const row = JSON.parse(String(options.body))
    if (table==='course_exam' && rows.some(r=>r.week_id===row.week_id && r.package_name===row.package_name)) {
      return Response.json({code:'23505',message:'duplicate'},{status:409})
    }
    if (table==='course_vocab_check' && rows.some(r=>r.test_id===row.test_id && r.student_id===row.student_id)) {
      return Response.json({code:'23505',message:'duplicate'},{status:409})
    }
    if (table==='course_attempt' && rows.some(r=>r.exam_id===row.exam_id && r.student_id===row.student_id)) {
      return Response.json({code:'23505',message:'duplicate'},{status:409})
    }
    rows.push({id:'exam',...row})
    return new Response(null,{status:201})
  }
  const matches=rows.filter(row=>Array.from(url.searchParams).every(([k,v])=>{
    if(k==='class.learning_mode')return v==='eq.csat'
    if (k==='select' || k==='order') return true
    if (k==='or' && table==='course_activity') return row.student_id==null || v.includes('student_id.eq.'+row.student_id)
    if (k==='week.class_id') return v==='in.(class)' && row.week_id==='week'
    if (v.startsWith('in.(')) return v.slice(4,-1).split(',').includes(String(row[k]))
    return v==='eq.'+row[k]
  }))
  if (options?.method === 'PATCH') {
    for (const row of matches) {
      Object.assign(row,JSON.parse(String(options.body)))
      if(table==='course_attempt'&&Array.isArray(row.retry_rounds)) row.retry_count=row.retry_rounds.length
    }
  }
  const single = new Headers(options?.headers).get('accept')?.includes('vnd.pgrst.object')
  return Response.json(single ? matches[0] : matches)
}}})

const sample = process.env.EDUNOTE_PACKAGE_FIXTURE ?
  JSON.parse(readFileSync(process.env.EDUNOTE_PACKAGE_FIXTURE,'utf8')) :
  {format:'chu-typeset-export',version:1,material:{kind:'half_mock',name:'half',title:'주간 하프'},items:
    Array.from({length:12},(_,index)=>({seat:index+1,question_type:'topic',answer:'1',points:2,
      layout:[{t:'stem',html:'지문'}],explanation:{unit:String(index+1),answer:['①'],text:'풀이'}}))}
async function upload() {
  if(process.env.EDUNOTE_TEACHER_ZIP){
    const {inspectExam}=await import('@/lib/exam-upload')
    const zip=new File([new Uint8Array(readFileSync(process.env.EDUNOTE_TEACHER_ZIP))],'half.zip')
    const preview=await inspectExam([zip])
    expect(preview.count).toBe(12)
    return POST(new Request('http://localhost/import',{method:'POST',body:preview.body}),{params:Promise.resolve({classId:'class',weekId:'week'})})
  }
  const body = new FormData()
  body.set('manifest',new File([JSON.stringify(sample)],'data.json'))
  return POST(new Request('http://localhost/import',{method:'POST',body}),{params:Promise.resolve({classId:'class',weekId:'week'})})
}
const review = ()=>ReviewPage({params:Promise.resolve({exam:'exam',seat:'1'})})
const startedWeek = {id:'week',class_id:'class',start_date:'2025-01-01'}
describe('주차 등록 → 학생 OMR → 해설',()=>{
  beforeEach(()=>{
    catalog.tags=[]
    tables.set('week',[startedWeek])
    tables.set('course_exam',[])
    tables.set('course_attempt',[])
    tables.set('course_exam_recipient',[{exam_id:'exam',student_id:'student'}])
    Object.assign(auth,{teacher:true,student:'student',classes:['class']})
  })
  it.each(['attempt','vocabCheck'])('입력 마감 후 열린 양식에서도 최초 제출을 거절한다 %s',async op=>{
    tables.set('week',[{...startedWeek,course_policy:{mock:'ended',vocab:'closed',parent:'closed'}}])
    const form=new FormData()
    for(const [k,v] of Object.entries({op,classId:'class',weekId:'week',exam:'exam',testId:'vocab'}))form.set(k,v)
    expect(await courseAction({ok:false,message:''},form)).toMatchObject({ok:false,message:expect.stringContaining('입력 기간')})
    expect(tables.get('course_attempt')).toHaveLength(0)
  })
  it.each(['2099-12-31',null])('시작 전 또는 날짜 미정인 주차(%s)의 시험 제출과 재응시를 막는다',async start_date=>{
    tables.set('week',[{...startedWeek,start_date}])
    tables.set('course_exam',[{id:'exam',week_id:'week',items:[{type:'요지',answer:1,points:2}]}])
    tables.set('vocab_test',[{id:'vocab',week_id:'week',is_active:true}])
    tables.set('course_vocab_check',[{test_id:'vocab',student_id:'student',revision:0,online_rounds:[]}])
    notifyMock.mockClear()
    notifyRetry.mockClear()
    for(const op of ['attempt','mockRetry','vocabCheck','vocabStart','vocabRetry','vocabSubmit']){
      const form=new FormData()
      for(const [k,v] of Object.entries({op,classId:'class',weekId:'week',exam:'exam',testId:'vocab',answers:'[0]'})) form.set(k,v)
      expect(await courseAction({ok:false,message:''},form)).toMatchObject({ok:false,message:expect.stringContaining('시작')})
    }
    expect(tables.get('course_attempt')).toHaveLength(0)
    expect(tables.get('course_vocab_check')![0].revision).toBe(0)
    expect(notifyMock).not.toHaveBeenCalled()
    expect(notifyRetry).not.toHaveBeenCalled()
  })
  it('preserves the first submitted OMR answers when a second input method sends another request',async()=>{
    auth.teacher=false
    const first = Array(12).fill(1)
    tables.set('course_exam',[{id:'exam',week_id:'week',title:'하프',items:first.map(answer=>({answer,type:'요지',points:2}))}])
    const send=(answers:number[])=>{
      const form=new FormData()
      for(const [key,value] of Object.entries({op:'attempt',classId:'class',weekId:'week',exam:'exam',answers:JSON.stringify(answers)})) form.set(key,value)
      return courseAction({ok:false,message:''},form)
    }
    expect((await send(first)).ok).toBe(true)
    expect(await send(Array(12).fill(5))).toMatchObject({ok:true,message:expect.stringContaining('최초 답안을 유지')})
    expect(tables.get('course_attempt')).toHaveLength(1)
    expect(tables.get('course_attempt')![0].answers).toEqual(first)
  })

  it('모의고사 최초 성적과 오답 복습률을 분리하고 학부모 공개 범위를 지킨다',async()=>{
    notifyMock.mockClear()
    tables.set('class',[{id:'class',class_type:'regular'}])
    tables.set('class_period',[])
    tables.set('course_activity',[])
    const exam={id:'exam',week_id:'week',title:'하프',results_public:false,
      items:[1,2,3].map(answer=>({type:'빈칸',answer,points:2}))}
    tables.set('course_exam',[exam])
    const attempt={student_id:'student',exam_id:'exam',answers:[1,3,0],retry_rounds:[],retry_count:0}
    tables.set('course_attempt',[attempt])
    const submit=async(revision:string,picks:Record<string,string>)=>{
      const f=new FormData()
      for(const [k,v] of Object.entries({op:'mockRetry',classId:'class',weekId:'week',exam:'exam',revision,...picks})) f.set(k,v)
      return courseAction({ok:false,message:''},f)
    }
    const score=async(parent:boolean)=>renderToStaticMarkup(await CourseSummary({studentId:'student',view:'score',parent}))
    expect((await submit('0',{pick2:'2',pick3:'5'})).ok).toBe(true)
    expect(notifyMock).not.toHaveBeenCalled()
    expect(await score(false)).toContain('오답 복습률 50% · 1/2')
    const analysis=async(parent:boolean)=>renderToStaticMarkup(await CourseSummary({studentId:'student',view:'analysis',parent}))
    expect(await analysis(false)).not.toContain('/course/task/omr/')
    const pending=await score(false)
    expect(pending).toContain('남은 오답 다시 풀기 · 1문제')
    expect(pending).toContain('/course/task/omr/exam')
    const privateReport=await analysis(true)
    expect(privateReport).not.toContain('/course/task/omr/')
    expect(privateReport).not.toContain('남은 문제')
    exam.results_public=true
    const parent=await score(true)
    expect(parent).toContain('오답 복습률 50% · 1/2')
    expect(parent).toContain('3번')
    expect(parent).not.toContain('2번')
    expect(parent).not.toContain('/course/task/omr/')
    exam.results_public=false
    expect(await score(true)).not.toContain('오답 복습률')
    for(const parent of ['closed','open','closed']){
      tables.set('week',[{...startedWeek,course_policy:{mock:'ended',vocab:'off',parent}}])
      expect((await score(true)).includes('오답 복습률')).toBe(parent==='open')
    }
    expect((await submit('0',{pick3:'3'})).ok).toBe(false)
    expect((await submit('1',{pick3:'3'})).ok).toBe(true)
    expect(notifyMock).not.toHaveBeenCalled()
    expect(attempt.answers).toEqual([1,3,0])
    tables.set('week',[startedWeek])
    exam.results_public=true
    for(const guardian of [true,false]) {
      expect(await score(guardian)).toContain('오답 복습률 100% · 2/2')
      const summary=await analysis(guardian)
      expect(summary).not.toContain('재시험')
      expect(summary).not.toContain('/course/task/omr/')
    }
  })
  it('공개된 분석은 정답률을 표시하고 학생의 오답노트에만 문제 링크를 포함한다',async()=>{
    tables.set('class',[{id:'class',class_type:'regular'}])
    tables.set('class_period',[])
    tables.set('course_activity',[])
    tables.set('course_exam',[{id:'exam',week_id:'week',title:'하프 A형',package_name:'half',results_public:true,
      items:[{type:'빈칸',answer:3,points:2},{type:'빈칸',answer:1,points:2}]}])
    tables.set('course_attempt',[{student_id:'student',exam_id:'exam',answers:[2,1]}])
    const renderView=async(view:'analysis'|'wrongnote')=>renderToStaticMarkup(await CourseSummary({studentId:'student',view}))
    const student=await renderView('analysis')
    expect(student).toContain('오답이 있는 유형')
    expect(student).toContain('빈칸')
    expect(student).not.toContain('1/2 오답')
    expect(student).toContain('50%')
    expect(student).not.toContain('/course/review/')
    expect(student).not.toContain('/course/review/exam/2')
    const wrongnote=await renderView('wrongnote')
    expect(wrongnote).toContain('/course/review/exam/1')
    expect(wrongnote).not.toContain('/course/review/exam/2')
    auth.student=null
    const parent=await renderView('analysis')
    expect(parent).toContain('오답이 있는 유형')
    expect(parent).toContain('빈칸')
    expect(parent).not.toContain('1/2 오답')
    expect(parent).toContain('50%')
    expect(parent).not.toContain('/course/review/')
    expect(await renderView('wrongnote')).not.toContain('/course/review/')
    tables.get('course_exam')![0].results_public = false
    const hidden = renderToStaticMarkup(await CourseSummary({studentId:'student', view:'analysis', parent:true}))
    expect(hidden).toContain('공개된 모의고사 결과가 아직 없어요')
    expect(hidden).not.toContain('하프 A형')
    expect(hidden).not.toContain('빈칸')
  })
  it('마감된 배정 시험은 읽기 전용으로 표시하고 열기 전 시험은 숨긴다',async()=>{
    tables.set('class',[{id:'class',class_type:'regular'}])
    for(const table of ['class_period','course_activity','course_vocab_check'])tables.set(table,[])
    tables.set('vocab_test',[{id:'v',week_id:'week',is_active:true,vocab_test_item:[{id:'v',test_number:1}]}])
    tables.set('course_exam',['exam','other'].map(id=>({id,week_id:'week',title:id,items:[]})))
    for(const mode of ['ended','closed']){
      tables.set('week',[{...startedWeek,course_policy:{mock:mode,vocab:mode,parent:'closed'}}])
      const course=await loadCourse('student')
      const work=await weeklyModel(course!,'student',false,[],{attendance:[]})
      expect(work?.tasks).toHaveLength(0)
      expect(work?.states.get('week')).toEqual(mode==='ended'?['모의고사 · 미응시 · 입력 마감','단어시험 · 결과 입력 전 · 입력 마감']:[])
    }
  })
  it('입력 마감 후에도 같은 주의 두 회차 복습을 유지하고 학부모 공개 범위를 지킨다',async()=>{
    tables.set('class',[{id:'class',class_type:'regular'}])
    for(const table of ['class_period','course_activity','course_vocab_check','vocab_test'])tables.set(table,[])
    const ids=['exam','other']
    tables.set('course_exam',ids.map(id=>({id,week_id:'week',title:id,items:[{type:'빈칸',answer:2,points:3}]})))
    tables.set('course_exam_recipient',ids.map(exam_id=>({exam_id,student_id:'student'})))
    tables.set('course_attempt',ids.map(exam_id=>({exam_id,student_id:'student',answers:[1],retry_rounds:[]})))
    for(const parent of ['open','closed']){
      tables.set('week',[{...startedWeek,course_policy:{mock:'ended',vocab:'off',parent}}])
      const course=await loadCourse('student')
      for(const own of [true,false]){
        const work=await weeklyModel({...course!,own},'student',false,own?[]:undefined,{attendance:[],familySheets:own?undefined:[]})
        const html=renderToStaticMarkup(work!.panel)
        expect(work?.tasks).toHaveLength(2)
        expect(work?.states.get('week')).toEqual([own||parent==='open'?'모의고사 · 오답 복습 2문제':'모의고사 · 공개 대기 2건'])
        expect(html.match(/href="\/course\/task\/omr\//g)??[]).toHaveLength(own?2:0)
        if(!own&&parent==='closed')expect(html).not.toMatch(/오답 복습|0 \/ 3점/)
      }
    }
  })
  it('홈은 이번 주 학생 과제만 집계하고 지난 미제출과 학부모 조회를 분리한다',async()=>{
    const date = (days:number)=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Seoul'}).format(Date.now()+days*86400000)
    tables.set('class',[{id:'class',class_type:'regular'}])
    tables.set('class_period',[])
    tables.set('course_activity',[])
    tables.set('course_vocab_check',[])
    tables.set('week',[-7,0,7].map((days,i)=>({id:'w'+i,class_id:'class',week_number:i+1,start_date:date(days)})))
    tables.set('vocab_test',[0,1,2].map(i=>({id:'t'+i,week_id:'w'+i,title:'단어시험'+i,is_active:true,vocab_test_item:[{id:'v',test_number:1}]})))
    tables.set('course_exam',[{id:'exam',week_id:'w1',title:'이번 주 하프',items:[]}])
    const html=async()=>renderToStaticMarkup(await CourseSummary({studentId:'student'}))
    const student=await html()
    expect(student).toMatch(/이번 주 할 일.*?>2개</)
    expect(student).toContain('지난 주차 남은 할 일 1개')
    expect(student).toContain('답안 입력하기')
    expect(student).toContain('/course/task/omr/exam')
    expect(student).toContain('/course/task/vocab/t1')
    expect(student).not.toContain('자가채점 저장')
    expect(student).not.toContain('단어시험2')
    tables.get('course_exam')!.push({id:'earlier',week_id:'w1',title:'지난 배정 시험',items:[]})
    tables.get('course_exam_recipient')!.push({exam_id:'earlier',student_id:'student'})
    const single=await html()
    expect(single).not.toContain('지난 배정 시험')
    expect(single).toContain('같은 주차의 다른 시험')
    const pending=renderToStaticMarkup(await CourseSummary({studentId:'student',view:'allTasks'}))
    expect(pending).toContain('지난 배정 시험')
    expect(pending).toContain('data-compact-tasks')
    const cards=pending.match(/<a [^>]*class="student-task-card"[^>]*>.*?<\/a>/g)??[]
    expect(cards.some(card=>card.includes('/course/task/omr/exam"')&&card.includes('모의고사 답안 입력'))).toBe(true)
    expect(cards.some(card=>card.includes('/course/task/vocab/t1"')&&card.includes('단어시험 결과 입력'))).toBe(true)
    expect(pending).not.toContain('첫 시험 오답 체크')
    auth.student=null
    const parent=await html()
    expect(parent).toContain('미응시')
    expect(parent).not.toContain('/course/task/')
    expect(parent).not.toContain('자가채점 저장')
  })
  it('hides previously assigned individual homework and rejects stale submission or assignment forms',async()=>{
    tables.set('class',[{id:'class',class_type:'regular'}])
    tables.set('class_period',[])
    tables.set('week',[{id:'week',class_id:'class',week_number:1,start_date:'2025-01-01'}])
    tables.set('course_exam',[])
    tables.set('course_activity',[
      {id:'old',kind:'homework',week_id:'week',student_id:'student',title:'OLD_HOMEWORK',state:'open'},
      {id:'video',kind:'makeup',week_id:'week',student_id:'student',title:'QA_VIDEO',state:'open',url:'https://example.com/video'},
    ])
    const html=renderToStaticMarkup(await CourseSummary({studentId:'student',view:'lessons'}))
    expect(html).toContain('QA_VIDEO')
    expect(html).not.toContain('OLD_HOMEWORK')
    expect(html).not.toContain('숙제 제출')
    for (const op of ['respond','followup','activity']) {
      const form=new FormData()
      form.set('op',op)
      form.set('kind','homework')
      expect(await courseAction({ok:false,message:''},form)).toEqual({
        ok:false,message:'개별 온라인 숙제는 더 이상 사용하지 않습니다.',
      })
    }
    expect(tables.get('course_activity')).toHaveLength(2)
  })
  it('제출을 마친 학생 체크리스트는 완료 내역에 남고 다시 제출하라는 링크를 표시하지 않는다',async()=>{
    const today=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Seoul'}).format(new Date())
    tables.set('class',[{id:'class',class_type:'regular',learning_mode:'csat'}])
    tables.set('class_period',[])
    tables.set('course_activity',[])
    tables.set('week',[{...startedWeek,week_number:1,start_date:today,course_tasks:['Day 1']}])
    tables.set('course_exam',[{id:'exam',week_id:'week',title:'독해',items:[]}])
    tables.set('vocab_test',[])
    const sheet={week_id:'week',submitted:true,remaining:[],completed:['Day 1'],checks:1,revision:0}
    const html=renderToStaticMarkup(await CourseSummary({studentId:'student',view:'tasks',sheets:[sheet],overview:{attendance:[]}}))
    expect(html).toContain('1 / 2 완료')
    expect(html).toMatch(/완료 내역.*숙제.*제출 완료/)
    expect(html).not.toContain('/course/task/homework/')
    const checking=renderToStaticMarkup(await CourseSummary({studentId:'student',view:'tasks',sheets:[{...sheet,submitted:false}],overview:{attendance:[]}}))
    expect(checking).toContain('선생님 확인 중')
    expect(checking).not.toContain('/course/task/homework/')
    const empty={...sheet,submitted:false,completed:[],checks:0}
    const retry=renderToStaticMarkup(await CourseSummary({studentId:'student',view:'tasks',sheets:[empty],overview:{attendance:[]}}))
    expect(retry).toContain('/course/task/homework/week')
    expect(retry).toContain('1개 · 제출 전')
  })
  it('학생 홈은 과제가 없는 오늘 수업도 보여주고 6일 전 과제는 지난 수업으로 분리한다',async()=>{
    const date=(days:number)=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Seoul'}).format(Date.now()+days*86400000)
    tables.set('class',[{id:'class',class_type:'regular',learning_mode:'csat'}])
    for(const key of ['class_period','course_activity','course_exam','vocab_test']) tables.set(key,[])
    const lesson={id:'today',class_id:'class',week_number:3,start_date:date(0)}
    const past={...lesson,id:'past',week_number:2,start_date:date(-6),course_tasks:['복습']}
    const future={...lesson,id:'future',week_number:4,start_date:date(1)}
    tables.set('week',[future,past,lesson])
    const view=async()=>renderToStaticMarkup(await CourseSummary({
      studentId:'student',view:'tasks',sheets:[],overview:{attendance:[
        {class_id:'class',date:date(0),status:'present',scanned_at:date(0)+'T04:40:45Z'},
      ]},
    }))
    const html=await view()
    expect(html).toMatch(/오늘 수업 · 3주차.*출석 완료.*등원 13:40.*아직 등록된 학습이 없어요.*지난 수업 · 숙제 1개.*2주차.*homework\/past/)
    expect(html).not.toContain('4주차')
    tables.set('course_exam',[{id:'exam',week_id:'past',title:'이전 모의고사',items:[]}])
    const family=renderToStaticMarkup(await CourseSummary({
      studentId:'student',view:'tasks',parent:true,overview:{familySheets:[],attendance:[
        {class_id:'other',date:date(0),status:'absent'},
        {class_id:'class',date:date(0),status:'present',scanned_at:date(0)+'T04:40:45Z'},
      ]},
    }))
    expect(family).toMatch(/오늘 수업 · 3주차.*출석 완료.*등원 13:40/)
    expect(family).toMatch(/지난 수업 · 숙제 1개 · 미응시 1건.*2주차.*이전 모의고사.*1개 · 제출 전/)
    tables.set('course_exam',[])
    expect(family).not.toMatch(/4주차|결석|course\/task/)

    tables.set('week',[{...lesson,course_tasks:['독해','복습']}])
    expect(await view()).toMatch(/오늘 수업 · 3주차.*homework\/today.*2개 · 제출 전.*숙제 체크하기/)
    const currentFamily=renderToStaticMarkup(await CourseSummary({
      studentId:'student',view:'tasks',parent:true,overview:{attendance:[],familySheets:[]},
    }))
    expect(currentFamily).toContain('2개 · 제출 전')
    expect(currentFamily).not.toMatch(/독해|복습|course\/task|<form|미제출 · 마감/)
    tables.set('week',[future,past])
    expect(await view()).toMatch(/최근 수업 · 2주차.*출결 미기록.*homework\/past/)
  })
  it('학생 홈은 이번 주 시험 두 건과 조교가 기록한 숙제만 집계하고 지난 미완료는 따로 표시한다',async()=>{
    const date=(days:number)=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Seoul'}).format(Date.now()+days*86400000)
    tables.set('class',[{id:'class',class_type:'regular'}])
    tables.set('class_period',[])
    tables.set('course_activity',[])
    tables.set('course_vocab_check',[])
    tables.set('week',[-8,0].map((days,i)=>({id:'w'+i,class_id:'class',week_number:i+1,start_date:date(days)})))
    tables.set('course_exam',[{id:'exam',week_id:'w1',title:'주간 하프',items:[]}])
    tables.set('vocab_test',[{id:'words',week_id:'w1',is_active:true,title:'단어시험',vocab_test_item:[{id:'v',test_number:1}]}])
    const current={week_id:'w1',submitted:true,completed:['Day 1','Day 2'],remaining:[] as string[],checks:0,revision:0}
    const past={...current,week_id:'w0',completed:[],remaining:['지난주 복습']}
    const tasks=async(sheet:typeof current,parent=false)=>renderToStaticMarkup(await CourseSummary({
      studentId:'student',view:'tasks',sheets:[past,sheet],parent,
    }))
    const complete=await tasks(current)
    expect(complete).toContain('1 / 3 완료')
    expect(complete).toContain('/course/task/omr/exam')
    expect(complete).toContain('/course/task/vocab/words')
    expect(complete).toContain('지난 주차 남은 할 일 1개')
    expect(complete).toContain('지난주 복습')
    const partial={...current,completed:['Day 1'],remaining:['Day 2']}
    const incomplete=await tasks(partial)
    expect(incomplete).toContain('0 / 3 완료')
    expect(incomplete).toMatch(/미완료 1개.*?남은 숙제 확인하기.*?Day 2/)
    const guardian=await tasks(partial,true)
    auth.student=null
    const staff=await tasks(partial)
    for(const markup of [guardian,staff]){
      expect(markup).not.toMatch(/지난주 복습|Day 2|남은 숙제 확인하기|\/course\/task\//)
    }
  })
  it('홈에는 당장 가능한 시험부터 표시하고, 보호자에게는 읽기 전용 요약만 제공한다',async()=>{
    const today = new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Seoul'}).format(new Date())
    tables.set('class',[{id:'class',class_type:'regular'}])
    tables.set('class_period',[])
    tables.set('week',[{...startedWeek,week_number:6,start_date:today}])
    tables.set('course_activity',[])
    tables.set('course_exam',[{id:'exam',week_id:'week',title:'이번 주 모의고사',results_public:true,
      items:[{type:'빈칸',answer:2,points:3}]}])
    tables.set('vocab_test',[{id:'words',week_id:'week',is_active:true,title:'어휘 1회',vocab_test_item:[{id:'v',test_number:1}]}])
    tables.set('course_vocab_check',[])
    const sheet={week_id:'week',submitted:true,remaining:['Day 5'],completed:['Day 1'],revision:0,checks:0}
    const view=async(parent:boolean,item=sheet)=>renderToStaticMarkup(await CourseSummary({
      studentId:'student',view:'tasks',parent,sheets:parent?undefined:[item],
      overview:{attendance:[{date:today,class_id:'class',status:'present'}],familySheets:parent?[item]:undefined},
    }))
    const before=await view(true)
    expect(before).toContain('숙제 1개 · 단어시험 결과 입력 전')
    expect(before).not.toMatch(/<form|\/course\/task\//)
    tables.set('course_attempt',[{exam_id:'exam',student_id:'student',answers:[2],retry_rounds:[]}])
    const active=await view(false)
    expect(active).toContain('단어시험 결과 입력')
    expect(active.indexOf('단어시험 결과 입력')).toBeLessThan(active.indexOf('이번 주 모의고사'))
    expect(active).toContain('남은 범위 · Day 5')
    expect(active).not.toContain('남은 숙제 확인하기')
    const closed=await view(false,{...sheet,submitted:false,completed:[],remaining:[]})
    expect(closed).toContain('1 / 3 완료')
    expect(closed).toContain('미제출 · 선생님께 제출')
    tables.set('course_vocab_check',[{test_id:'words',student_id:'student',marked_items:[{id:'v',missed:false}],online_rounds:[]}])
    const finished={...sheet,remaining:[]}
    expect(await view(false,finished)).toContain('이번 주 학습 완료')
    expect(await view(true,finished)).toContain('이번 주 학습을 모두 마쳤어요.')
    tables.get('course_exam')![0].results_public=false
    const waiting=await view(true,finished)
    expect(waiting).toContain('결과 공개 전')
    expect(waiting).not.toContain('3 / 3점')
  })
  it('수기로 미제출을 기록한 숙제는 학생 홈에 재접수나 편집 동작을 제공하지 않는다',async()=>{
    tables.set('class',[{id:'class',class_type:'regular'}])
    tables.set('class_period',[])
    tables.set('course_activity',[])
    tables.set('vocab_test',[])
    tables.set('week',[{...startedWeek,week_number:1,start_date:new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Seoul'}).format(new Date())}])
    const sheet={week_id:'week',submitted:false,completed:[],remaining:[],checks:0,revision:0}
    const html=renderToStaticMarkup(await CourseSummary({studentId:'student',view:'tasks',sheets:[sheet]}))
    expect(html).toContain('미제출 · 선생님께 제출')
    expect(html).not.toMatch(/<form|<input|<button|<textarea|재제출|재접수|남은 숙제 확인하기/)
  })
  it('강사만 회차를 열고 제출 학생만 본인 오답 원문을 읽는다',async()=>{
    auth.teacher=false
    expect((await upload()).status).toBe(403)
    auth.teacher=true
    expect((await upload()).status).toBe(201)
    expect((await upload()).status).toBe(200)
    expect(tables.get('course_exam')).toHaveLength(1)
    tables.get('course_exam')![0].week=startedWeek
    await expect(review()).rejects.toThrow()
    auth.teacher=false
    const form=new FormData()
    for(const [k,v] of Object.entries({op:'attempt',classId:'class',weekId:'week',exam:'exam',answers:JSON.stringify(Array(12).fill(0))})) form.set(k,v)
    expect((await courseAction({ok:false,message:''},form)).ok).toBe(false)
    form.set('answers',JSON.stringify([...Array(11).fill(0),1]))
    const first = await courseAction({ok:false,message:''},form)
    expect(first.ok).toBe(true)
    expect(first.message).toContain('점 · 오답')
    expect(renderToStaticMarkup(await review())).toContain('해설 1번')
    auth.student='another-student'
    await expect(review()).rejects.toThrow()
    auth.student=null
    await expect(review()).rejects.toThrow()
    auth.student='student'
    auth.classes=['different-class']
    await expect(review()).rejects.toThrow()
  })
})


it('단어시험을 고정하고 종이시험 오답만 재응시한다', async () => {
  const words = ['read','buy','walk'].map((word,i)=>({
    id:String(i), vocab_test_id:'vocab', vocab_word:{english_word:word, correct_answer:['읽다','구매하다','걷다'][i]}, vocab_word_variant:null,
  }))
  const record = {test_id:'vocab',student_id:'student',revision:0,online_rounds:[] as QuizRound[],
    marked_items:words.map(word=>({id:word.id,missed:word.id==="2"}))}
  tables.set('week',[startedWeek])
  tables.set('vocab_test',[{id:'vocab',week_id:'week',is_active:true}])
  tables.set('vocab_test_item',words)
  tables.set('course_vocab_check',[record])
  Object.assign(auth,{teacher:false,student:'student',classes:['class']})
  async function act(op:string, extra:Record<string,string>={}) {
    const form = new FormData()
    for(const [k,v] of Object.entries({op,classId:'class',weekId:'week',testId:'vocab',revision:String(record.revision),...extra})) form.set(k,v)
    return courseAction({ok:false,message:''},form)
  }
  expect((await act('vocabStart',{classId:'other'})).ok).toBe(false)
  tables.set('week',[startedWeek,{...startedWeek,id:'other-week'}])
  expect((await act('vocabStart',{weekId:'other-week'})).ok).toBe(false)
  expect((await act('vocabStart',{weekId:''})).ok).toBe(false)
  expect(record.revision).toBe(0)
  expect((await act('vocabStart')).ok).toBe(true)
  expect((await act('vocabStart')).ok).toBe(false)
  expect((await act('vocabSubmit',{'answer-2':'걷다'})).ok).toBe(false)
  expect(record.online_rounds[1].map(item=>item.id)).toEqual(['2'])
  const options=retryChoices(record.online_rounds[1][0],record.online_rounds[0],1)
  const access = await import('@/lib/course-access')
  const lookup = vi.spyOn(access,'activeClasses').mockRejectedValueOnce({message:'TypeError: fetch failed'})
  const {revalidatePath}=await import('next/cache')
  vi.mocked(revalidatePath).mockClear()
  tables.get('vocab_test')![0].is_active=false
  tables.set('week',[{...startedWeek,course_policy:{mock:'closed',vocab:'ended',parent:'closed'}}])
  const saved=await act('vocabSubmit',{'choice-2':String(options.indexOf('걷다')+1)})
  expect(saved).toMatchObject({ok:true,quiz:{correct:1,total:1,status:'passed',revision:record.revision}})
  expect(revalidatePath).not.toHaveBeenCalled()
  expect(record.online_rounds[1][0].verdict).toBe('correct')
  expect(lookup).toHaveBeenCalledTimes(2)
  lookup.mockRestore()
  const previous=String(record.revision-1)
  expect((await act('vocabSubmit',{revision:previous,'choice-2':String(options.indexOf('걷다')+1)})).ok).toBe(true)
  expect((await act('vocabSubmit',{revision:previous,'choice-2':''})).ok).toBe(false)
  expect(record.revision).toBe(Number(previous)+1)
  expect(notifyRetry).not.toHaveBeenCalled()
  expect((await act('vocabRetry')).ok).toBe(false)
})

it('종이시험 채점 결과를 한 번만 저장하고 오답이 있으면 재시험 알림을 요청한다',async()=>{
  Object.assign(auth,{teacher:false,student:'student',classes:['class']})
  tables.set('week',[startedWeek])
  const words=['read','buy'].map((word,i)=>({id:String(i),test_number:i+1,vocab_word:{english_word:word,correct_answer:['읽다','사다'][i]},vocab_word_variant:null}))
  tables.set('vocab_test',[{id:'vocab',week_id:'week',is_active:true,item_count:words.length,vocab_test_item:words}])
  for(const missed of [false,true]){
    tables.set('course_vocab_check',[])
    notifyRetry.mockClear()
    const form=new FormData()
    for(const [k,v] of Object.entries({op:'vocabCheck',classId:'class',weekId:'week',testId:'vocab',itemIds:'0,1'}))form.set(k,v)
    gradePaperAnswers.mockClear()
    form.set('missed','1')
    expect((await courseAction({ok:false,message:''},form)).ok).toBe(false)
    form.delete('missed')
    form.set('answer-0','읽다')
    form.set('answer-1',missed?'오답':'사다')
    expect((await courseAction({ok:false,message:''},form)).ok).toBe(true)
    const rounds=tables.get('course_vocab_check')![0].online_rounds as QuizRound[]
    expect(rounds).toHaveLength(1)
    expect(rounds[0]).toHaveLength(2)
    expect(rounds[0].every(item=>item.paper)).toBe(true)
    expect(rounds[0].filter(i=>i.verdict==='wrong').map(i=>i.id)).toEqual(missed?['1']:[])
    // A second tab may load the same questions in a different database order.
    const original=structuredClone(tables.get('course_vocab_check'))
    words.reverse()
    expect(await courseAction({ok:false,message:''},form)).toMatchObject({ok:false,message:expect.stringContaining('이미')})
    form.set('answer-0','오답')
    expect(await courseAction({ok:false,message:''},form)).toMatchObject({ok:false,message:expect.stringContaining('최초')})
    expect(gradePaperAnswers).toHaveBeenCalledOnce()
    words.reverse()
    expect(tables.get('course_vocab_check')).toEqual(original)
    expect(notifyRetry).toHaveBeenCalledTimes(missed?1:0)
  }
})

it('학생 문항 질문은 본인 응시 기록과 주차를 검증하고 서버 시험명을 사용한다',async()=>{
  const exam='11111111-1111-4111-8111-111111111111'
  Object.assign(auth,{teacher:false,student:'student',classes:['class']})
  tables.set('week',[startedWeek])
  tables.set('course_activity',[])
  tables.set('course_exam',[{id:exam,title:'하프 1회',week_id:'week'}])
  tables.set('course_attempt',[{exam_id:exam,student_id:'other',answers:[1]}])
  const f=new FormData()
  for(const [k,v] of Object.entries({op:'ask',studentId:'other',classId:'class',weekId:'week',exam,seat:'1',title:'근거가 어디인가요?',url:'https://example.org'}))f.set(k,v)
  const send=()=>courseAction({ok:false,message:''},f)
  expect((await send()).ok).toBe(false)
  tables.set('course_attempt',[{exam_id:exam,student_id:'student',answers:[1]}])
  for(const start_date of ['2019-01-01','2099-01-01']){
    tables.set('week',[{...startedWeek,start_date}])
    expect((await send()).ok).toBe(false)
  }
  tables.set('week',[startedWeek])
  expect((await send()).ok).toBe(true)
  expect(tables.get('course_activity')).toMatchObject([{student_id:'student',week_id:'week',title:'[하프 1회 · 1번] 근거가 어디인가요?',url:null}])
})

vi.mock('@/lib/api',()=>({
  getAuth:async()=>({user:{id:'teacher'},supabase:{}}),getTeacherId:async()=> 'teacher',assertWeekOwner:async()=>true,
  ok:(data:unknown)=>Response.json(data),err:(error:string)=>Response.json({error},{status:400}),
}))
it('단어장 엑셀에서 선택한 문항으로 종이시험 채점 후 오답만 재시험을 본다',async()=>{
  const {POST:parse}=await import('@/app/api/weeks/[id]/parse-vocab-xlsx/route')
  const {PGlite}=await import('@electric-sql/pglite')
  const {drizzle}=await import('drizzle-orm/pglite')
  const {replaceVocabTest}=await import('@/lib/services/vocab-tests')
  const XLSX=await import('xlsx')
  const book=XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(book,XLSX.utils.aoa_to_sheet([['단어','뜻'],...Array.from({length:20},(_,i)=>['word'+i,'뜻'+i])]),'단어장')
  const file:Buffer=process.env.EDUNOTE_TEACHER_XLSX?readFileSync(process.env.EDUNOTE_TEACHER_XLSX):XLSX.write(book,{type:'buffer'})
  const response=await parse(new Request('http://localhost/parse',{method:'POST',body:JSON.stringify({
    fileName:'words.xlsx',fileData:file.toString('base64')
  })}),{params:Promise.resolve({id:'week'})})
  expect(response.status).toBe(200)
  const {words}=await response.json()
  const pg=new PGlite()
  const week='00000000-0000-4000-8000-000000000031'
  const teacherId='00000000-0000-4000-8000-000000000001'
  const items=await (async()=>{
    try{
      for(const name of ['transaction-schema','compound-transaction-schema'])await pg.exec(readFileSync('tests/fixtures/'+name+'.sql','utf8'))
      await pg.query("insert into week(id,class_id,week_number) values($1,'00000000-0000-4000-8000-000000000021',1)",[week])
      const saved=await pg.query<{id:string,english_word:string}>(`insert into vocab_word(week_id,number,english_word,correct_answer)
        select $1,number,english_word,correct_answer from jsonb_to_recordset($2::jsonb) as w(number int,english_word text,correct_answer text)
        order by number returning id,english_word`,[week,JSON.stringify(words)])
      expect(saved.rows).toHaveLength(20)
      await drizzle(pg).transaction(tx=>replaceVocabTest({teacherId,tx:tx as unknown as import('@/lib/db/transaction').TeacherTransaction['tx']},
        week,'단어시험',saved.rows.slice(0,10).map(w=>({wordId:w.id,variantId:null,promptSource:'word',promptText:w.english_word}))))
      return (await pg.query<{id:string,test_number:number}>(`select i.id,i.test_number,to_jsonb(w) vocab_word,null vocab_word_variant
        from vocab_test_item i join vocab_word w on w.id=i.vocab_word_id order by i.test_number`)).rows
    }finally{await pg.close()}
  })()
  expect(items).toHaveLength(10)
  tables.set('week',[startedWeek])
  tables.set('vocab_test',[{id:'vocab',week_id:'week',is_active:true,item_count:items.length,vocab_test_item:items}])
  tables.set('course_vocab_check',[])
  Object.assign(auth,{teacher:false,student:'student',classes:['class']})
  const form=new FormData()
  for(const [key,value] of Object.entries({op:'vocabCheck',weekId:'week',classId:'class',testId:'vocab',itemIds:items.map(i=>i.id).sort().join(',')}))form.set(key,value)
  items.forEach((item,i)=>form.set('answer-'+item.id,i===2?'오답':'정답'))
  expect(await courseAction({ok:false,message:''},form)).toMatchObject({ok:true})
  const record=tables.get('course_vocab_check')![0]
  record.revision=0
  const round=(record.online_rounds as QuizRound[])[0]
  expect(round).toHaveLength(10)
  form.set('op','vocabRetry')
  form.set('revision','0')
  expect(await courseAction({ok:false,message:''},form)).toMatchObject({ok:true})
  const retry=(record.online_rounds as QuizRound[])[1]
  expect(retry.map(i=>i.id)).toEqual([items[2].id])
  form.set('op','vocabSubmit')
  form.set('revision','1')
  for(const item of retry)form.set('choice-'+item.id,String(retryChoices(item,round,1).indexOf(item.meaning.trim())+1))
  expect(await courseAction({ok:false,message:''},form)).toMatchObject({ok:true,quiz:{correct:1,status:'passed'}})
},30000)
vi.mock('@/lib/services/course-roster',()=>({addExam:(_group:string,row:object)=>db.from('course_exam').insert(row)}))
vi.mock('@/lib/services/learning-grade',()=>({savePaper:(row:object)=>db.from('course_vocab_check').insert(row)}))
vi.mock('@/lib/services/course-events',()=>({
  saveAttempt:async(input:{exam:string;student:string;answers:number[]},review?:{rounds:unknown[];round:unknown})=>{
    const key={exam_id:input.exam,student_id:input.student}
    if(!review)return !(await db.from('course_attempt').insert({...key,answers:input.answers})).error
    const updated=await db.from('course_attempt').update({retry_rounds:[...review.rounds,review.round],retry_notice:null,retry_message_id:null})
      .match(key).eq('retry_count',review.rounds.length).select('exam_id').maybeSingle()
    return !!updated.data
  },
}))
