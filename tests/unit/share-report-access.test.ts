import { beforeEach, expect, it, vi } from 'vitest'
import { loadReport } from '@/app/api/share/[token]/report'

const mock = vi.hoisted(()=>({student:vi.fn(),resolve:vi.fn(),access:vi.fn(),from:vi.fn(),read:vi.fn().mockResolvedValue(false)}))
vi.mock('@/lib/course-access',()=>({studentAccount:mock.student}))
vi.mock('@/lib/supabase/server',()=>({createServiceClient:()=>({from:mock.from})}))
vi.mock('@/lib/question-concept-service',()=>({loadConceptReviews:vi.fn()}))
vi.mock('@/lib/share-access',()=>({
  resolveShareToken:mock.resolve, loadShareAccess:mock.access,
  SHARE_CLOSED_ERROR:'closed', SHARE_EXPIRED_ERROR:'expired', SHARE_NOT_FOUND_ERROR:'not found',
}))

beforeEach(()=>vi.clearAllMocks())
it.each([['expired',410],['not_found',404]] as const)('rejects %s without querying student records',async(status,code)=>{
  mock.resolve.mockResolvedValue({status})
  expect((await loadReport('token',null)).status).toBe(code)
  expect(mock.access).not.toHaveBeenCalled()
  expect(mock.from).not.toHaveBeenCalled()
})
it('rejects closed enrollment before loading a requested period',async()=>{
  mock.resolve.mockResolvedValue({status:'ok',student:{id:'student'}})
  mock.access.mockResolvedValue({canView:false})
  expect((await loadReport('token','period')).status).toBe(403)
  expect(mock.from).not.toHaveBeenCalled()
})

vi.mock('@/lib/parent-access',()=>({canReadReport:mock.read}))
it('does not disclose an active report on possession of a link alone',async()=>{
  mock.resolve.mockResolvedValue({status:'ok',student:{id:'student'}})
  mock.access.mockResolvedValue({canView:true})
  expect((await loadReport('token',null)).status).toBe(401)
  expect(mock.from).not.toHaveBeenCalled()
})

it.each([
  {period:null, all:false, expected:['start','end']},
  {period:'old', all:false, expected:['past']},
  {period:'old', all:true, expected:['past','start','end','future']},
  {period:null, all:false, noPeriods:true, expected:['past','start','end','future']},
])('scopes regular and clinic attendance to the requested dates ($period, all=$all, noPeriods=$noPeriods)', async ({period,all,noPeriods,expected})=>{
  mock.resolve.mockResolvedValue({status:'ok',student:{id:'student',teacher_id:'teacher'}})
  mock.access.mockResolvedValue({canView:true,enrollments:[{class_id:'class'}]})
  mock.read.mockResolvedValueOnce(true)
  const dates={past:'2026-12-06',start:'2026-12-07',end:'2026-12-13',future:'2026-12-14'}
  const attendance=Object.entries(dates).map(([id,date])=>({id,date,status:'present'}))
  const rows:Record<string,unknown[]> = {
    class:[{id:'class',class_type:'regular'}],
    class_period:noPeriods?[]:[
      {id:'old',class_id:'class',start_date:'2026-12-01',end_date:dates.past,is_current:false},
      {id:'now',class_id:'class',start_date:dates.start,end_date:dates.end,is_current:true},
    ],
    week:attendance.map((row,i)=>({id:row.id,class_id:'class',week_number:i+1,start_date:row.date})),
    attendance:attendance.map(row=>({...row,class_id:'class'})),
    clinic_attendance:attendance,
  }
  mock.from.mockImplementation((table:string)=>({
    data:rows[table]??[], select(){return this}, in(){return this}, order(){return this}, eq(){return this},
  }))
  const response=await loadReport('token',period,all)
  expect(response.status).toBe(200)
  const report=await response.json()
  const ids=(data:{id:string}[])=>data.map(row=>row.id)
  expect(ids(report.weeks)).toEqual(expected)
  expect(ids(report.attendance)).toEqual(expected)
  expect(ids(report.clinicAttendance)).toEqual(expected)
})

it('redacts legacy scores, notes, answers and averages on re-closing a shared week while preserving homework',async()=>{
  mock.resolve.mockResolvedValue({status:'ok',student:{id:'student',teacher_id:'teacher'}})
  mock.access.mockResolvedValue({canView:true,enrollments:[{class_id:'class'}]})
  mock.read.mockResolvedValue(true)
  const week={id:'w',class_id:'class',week_number:1,start_date:'2025-01-01',reading_total:10,vocab_total:10,
    answer_sheet_path:'private.pdf',course_policy:{parent:'closed'}}
  const rows:Record<string,unknown[]>={class:[{id:'class',class_type:'regular'}],week:[week],
    week_score:[{week_id:'w',id:'score',homework_done:3,reading_correct:7,vocab_correct:8,vocab_retake_correct:9,memo:'secret'}]}
  mock.from.mockImplementation((table:string)=>({
    data:rows[table]??[],select(){return this},in(){return this},order(){return this},eq(){return this},
  }))
  for(const mode of ['closed','open','closed','after','2099-01-01T12:00:00+09:00']){
    week.course_policy.parent=mode
    mock.from.mockClear()
    const report=await (await loadReport('token',null,true)).json()
    expect(report.weekScores[0].homework_done).toBe(3)
    expect(JSON.stringify(report)).not.toContain('private.pdf')
    if(mode==='open'){
      expect(report.weekScores[0].reading_correct).toBe(7)
      expect(report.classAverages.w.vocabRate).toBe(80)
      expect(mock.from).toHaveBeenCalledWith('student_vocab_answer')
    }else{
      expect(report.weekScores[0]).toMatchObject({reading_correct:null,vocab_correct:null,vocab_retake_correct:null,memo:null})
      expect(report.classAverages).toEqual({})
      expect(mock.from).not.toHaveBeenCalledWith('student_answer')
      expect(mock.from).not.toHaveBeenCalledWith('student_vocab_answer')
    }
  }
  week.course_policy.parent='closed'
  for(const student of ['other','student']){
    mock.student.mockResolvedValue(student)
    const report=await (await loadReport('token',null,true,true)).json()
    expect(report.weekScores[0].reading_correct).toBe(student==='student'?7:null)
  }
})
