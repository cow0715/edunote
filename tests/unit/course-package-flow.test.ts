import { retryChoices, type QuizRound } from '@/lib/course-vocab-quiz'
import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { createClient } from '@supabase/supabase-js'
import { POST } from '@/app/api/course/packages/[classId]/[weekId]/route'
import { courseAction } from '@/app/course/actions'
import ReviewPage from '@/app/course/review/[exam]/[seat]/page'
import { CourseSummary } from '@/components/course/course-summary'

const auth = vi.hoisted(()=>({ teacher:true, student:'student' as string|null, classes:['class'] }))
vi.mock('@/lib/course-access',()=>({
  staffClasses:async()=>({teacher:auth.teacher,classes:auth.classes.map(id=>({id}))}),
  activeClasses:async()=>auth.classes, studentAccount:async()=>auth.student,
}))
vi.mock('next/cache',()=>({revalidatePath:vi.fn()}))
const notifyMock=vi.hoisted(()=>vi.fn().mockResolvedValue(undefined))
const notifyRetry = vi.hoisted(() => vi.fn().mockResolvedValue(undefined))
vi.mock('next/server',async (load) => ({
  ...await load<typeof import('next/server')>(), after: (work: () => Promise<void>) => work(),
}))
vi.mock('@/lib/course-retry-delivery',()=>({dispatchCourseRetryNotice:notifyRetry,dispatchMockNotice:notifyMock}))
vi.mock('@/lib/supabase/service',()=>({createServiceClient:()=>db}))
const tables = new Map<string, Array<Record<string,unknown>>>()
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
    rows.push({id:'exam',...row})
    return new Response(null,{status:201})
  }
  const matches=rows.filter(row=>Array.from(url.searchParams).every(([k,v])=>{
    if (k==='select' || k==='order') return true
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
function upload() {
  const body = new FormData()
  body.set('manifest',new File([JSON.stringify(sample)],'data.json'))
  return POST(new Request('http://localhost/import',{method:'POST',body}),{params:Promise.resolve({classId:'class',weekId:'week'})})
}
const review = ()=>ReviewPage({params:Promise.resolve({exam:'exam',seat:'1'})})
describe('주차 등록 → 학생 OMR → 해설',()=>{
  beforeEach(()=>{
    tables.set('week',[{id:'week',class_id:'class'}])
    tables.set('course_exam',[])
    tables.set('course_attempt',[])
    tables.set('course_exam_recipient',[{exam_id:'exam',student_id:'student'}])
    Object.assign(auth,{teacher:true,student:'student',classes:['class']})
  })
  it('모의고사 최초 성적과 오답 재시험을 분리하고 학부모 공개 범위를 지킨다',async()=>{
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
    expect(notifyMock).toHaveBeenCalledWith('exam','student','하프',1,1)
    expect(await score(false)).toContain('2차 재시험 대기 · 남은 오답 1개')
    expect(await score(true)).not.toContain('재시험 대기')
    expect((await submit('0',{pick3:'3'})).ok).toBe(false)
    expect((await submit('1',{pick3:'3'})).ok).toBe(true)
    expect(notifyMock).toHaveBeenCalledTimes(1)
    expect(attempt.answers).toEqual([1,3,0])
    exam.results_public=true
    for(const parent of [true,false])expect(await score(parent)).toContain('2차 재시험 통과')
  })
  it('공개된 분석에는 유형별 정답률을 표시하고 학생 오답노트에서 해당 문항만 연결한다',async()=>{
    tables.set('class',[{id:'class',class_type:'regular'}])
    tables.set('class_period',[])
    tables.set('course_activity',[])
    tables.set('course_exam',[{id:'exam',week_id:'week',title:'하프 A형',package_name:'half',results_public:true,
      items:[{type:'빈칸',answer:3,points:2},{type:'빈칸',answer:1,points:2}]}])
    tables.set('course_attempt',[{student_id:'student',exam_id:'exam',answers:[2,1]}])
    const renderView=async(view:'analysis'|'wrongnote')=>renderToStaticMarkup(await CourseSummary({studentId:'student',view}))
    const student=await renderView('analysis')
    expect(student).toContain('빈칸 정답률')
    expect(student).toContain('1/2 정답 · 50%')
    const wrongnote=await renderView('wrongnote')
    expect(wrongnote).toContain('/course/review/exam/1')
    expect(wrongnote).not.toContain('/course/review/exam/2')
    auth.student=null
    const parent=await renderView('analysis')
    expect(parent).toContain('빈칸 정답률')
    expect(parent).toContain('1/2 정답 · 50%')
    expect(parent).not.toContain('/course/review/')
    expect(await renderView('wrongnote')).not.toContain('/course/review/')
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
    expect(student).toContain('답안지 열기')
    expect(student).toContain('/course/task/omr/exam')
    expect(student).toContain('/course/task/vocab/t1')
    expect(student).not.toContain('자가채점 저장')
    expect(student).not.toContain('단어시험2')
    tables.get('course_exam')!.push({id:'earlier',week_id:'w1',title:'지난 배정 시험',items:[]})
    tables.get('course_exam_recipient')!.push({exam_id:'earlier',student_id:'student'})
    const single=await html()
    expect(single).not.toContain('지난 배정 시험')
    expect(single).toContain('같은 주차의 다른 시험')
    expect(renderToStaticMarkup(await CourseSummary({studentId:'student',view:'allTasks'}))).toContain('지난 배정 시험')
    auth.student=null
    const parent=await html()
    expect(parent).toContain('OMR 미제출')
    expect(parent).not.toContain('/course/task/')
    expect(parent).not.toContain('자가채점 저장')
  })
  it('강사만 회차를 열고 제출 학생만 본인 오답 원문을 읽는다',async()=>{
    auth.teacher=false
    expect((await upload()).status).toBe(403)
    auth.teacher=true
    expect((await upload()).status).toBe(201)
    expect((await upload()).status).toBe(200)
    expect(tables.get('course_exam')).toHaveLength(1)
    await expect(review()).rejects.toThrow()
    auth.teacher=false
    const form=new FormData()
    for(const [k,v] of Object.entries({op:'attempt',classId:'class',weekId:'week',exam:'exam',answers:JSON.stringify(Array(12).fill(0))})) form.set(k,v)
    expect((await courseAction({ok:false,message:''},form)).ok).toBe(true)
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
  tables.set('week',[{id:'week',class_id:'class'}])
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
  tables.set('week',[{id:'week',class_id:'class'},{id:'other-week',class_id:'class'}])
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

it('종이시험 만점은 즉시 통과하고 오답이 있을 때만 알림을 요청한다',async()=>{
  Object.assign(auth,{teacher:false,student:'student',classes:['class']})
  tables.set('week',[{id:'week',class_id:'class'}])
  const words=['read','buy'].map((word,i)=>({id:String(i),test_number:i+1,vocab_word:{english_word:word,correct_answer:['읽다','사다'][i]},vocab_word_variant:null}))
  tables.set('vocab_test',[{id:'vocab',week_id:'week',is_active:true,vocab_test_item:words}])
  for(const missed of [false,true]){
    tables.set('course_vocab_check',[])
    notifyRetry.mockClear()
    const form=new FormData()
    for(const [k,v] of Object.entries({op:'vocabCheck',classId:'class',weekId:'week',testId:'vocab',itemIds:'0,1'}))form.set(k,v)
    if(missed)form.set('missed','1')
    expect((await courseAction({ok:false,message:''},form)).ok).toBe(true)
    const rounds=tables.get('course_vocab_check')![0].online_rounds as QuizRound[]
    expect(rounds).toHaveLength(1)
    expect(rounds[0].map(item=>item.verdict)).toEqual(['correct',missed?'wrong':'correct'])
    expect(notifyRetry).toHaveBeenCalledTimes(missed?1:0)
  }
})
