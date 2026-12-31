import {beforeEach,expect,it,vi} from 'vitest'
import PreviewPage from '@/app/portal-preview/[studentId]/page'

const mocks=vi.hoisted(()=>({
  auth:vi.fn(),teacher:vi.fn(),access:vi.fn(),eq:vi.fn(),report:vi.fn(),student:vi.fn(),
}))
vi.mock('@/app/course/questions/student-questions',()=>({StudentQuestions:vi.fn()}))
vi.mock('@/app/course/task/student-task',()=>({StudentTask:vi.fn()}))
vi.mock('next/navigation',()=>({notFound:()=>{throw new Error('not found')}}))
vi.mock('@/lib/api',()=>({getAuth:mocks.auth,getTeacherId:mocks.teacher}))
vi.mock('@/lib/share-access',()=>({loadShareAccess:mocks.access}))
vi.mock('@/lib/supabase/service',()=>({createServiceClient:()=>({})}))
vi.mock('@/app/api/share/[token]/report',()=>({buildReport:mocks.report}))
vi.mock('@/app/api/homepage/board/server',()=>({previewPosts:async()=>[]}))
vi.mock('@/lib/db/transaction',()=>({withTeacherTransaction:async()=>undefined}))
vi.mock('@/lib/services/clinic-enrollments',()=>({studentClinic:vi.fn()}))
vi.mock('@/components/course/learning-portal',()=>({LearningPortal:vi.fn()}))
vi.mock('@/components/course/portal-preview',()=>({PortalPreview:vi.fn()}))

const studentId='11111111-1111-1111-1111-111111111111'
const page=(role='student')=>PreviewPage({params:Promise.resolve({studentId}),searchParams:Promise.resolve({role})})
beforeEach(()=>{
  vi.resetAllMocks()
  const db={from:()=>db,select:()=>db,eq:mocks.eq,maybeSingle:mocks.student}
  mocks.eq.mockReturnValue(db)
  mocks.auth.mockResolvedValue({supabase:db,user:{id:'owner'}})
  mocks.teacher.mockResolvedValue('teacher')
  mocks.student.mockResolvedValue({data:null})
})
it('rejects assistants, signed out users and unapproved teachers before student lookup',async()=>{
  mocks.auth.mockResolvedValueOnce({user:{id:'assistant',app_metadata:{assistant:true}}})
    .mockResolvedValueOnce({user:null})
  mocks.teacher.mockResolvedValue(null)
  for(let i=0;i<3;i++)await expect(page()).rejects.toThrow('not found')
  expect(mocks.student).not.toHaveBeenCalled()
})
it('scopes both audiences to the approved owner before privileged reads',async()=>{
  for(const role of ['student','parent'])await expect(page(role)).rejects.toThrow('not found')
  expect(mocks.eq).toHaveBeenCalledWith('teacher_id','teacher')
  expect(mocks.eq).toHaveBeenCalledWith('id',studentId)
  expect(mocks.access).not.toHaveBeenCalled()
  expect(mocks.report).not.toHaveBeenCalled()
})
it('rejects other role values',async()=>{
  await expect(page('admin')).rejects.toThrow('not found')
  expect(mocks.auth).not.toHaveBeenCalled()
})

it.each(['omr','vocab','homework'])('keeps %s preview navigation outside the read-only task',async view=>{
  mocks.student.mockResolvedValue({data:{id:studentId,teacher_id:'teacher',name:'Test'}})
  mocks.access.mockResolvedValue({canView:true})
  const result=await PreviewPage({params:Promise.resolve({studentId}),searchParams:Promise.resolve({role:'student',view,task:studentId})})
  const [header,body]=result.props.children
  expect(header.props['data-preview-switch']).toBe(true)
  expect(header.props.children[1].props.href).toBe('?role=student&tab=home')
  expect(body.props.inert).toBe(true)
  expect(body.props.children.props).toMatchObject({preview:true,kind:view,studentId})
})

it('constructs only the selected student report and never supplies a share token',async()=>{
  const student={id:studentId,teacher_id:'teacher',name:'Test'}
  mocks.student.mockResolvedValue({data:student})
  mocks.access.mockResolvedValue({canView:true})
  mocks.report.mockResolvedValue({ok:true,json:async()=>({})})
  for(const role of ['student','parent']){
    const view=await page(role)
    expect(mocks.report).toHaveBeenLastCalledWith(student,{canView:true},null,false,role==='student')
    const portal=view.props.children.at(-1).props.children
    expect(portal.props).toMatchObject({id:studentId,token:'',audience:role,previewReport:{}})
  }
})
