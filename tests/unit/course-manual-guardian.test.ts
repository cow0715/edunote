vi.mock('server-only',()=>({}))
import {beforeEach,expect,it,vi} from 'vitest'
import {courseSignupReadiness,sendCourseSignup} from '@/components/course/signup-alimtalk-actions'
import {readFileSync} from 'node:fs'

const mock=vi.hoisted(()=>({staff:vi.fn(),send:vi.fn(),from:vi.fn()}))
vi.mock('@/lib/course-access',()=>({staffClasses:mock.staff}))
vi.mock('@/lib/supabase/service',()=>({createServiceClient:()=>({from:mock.from})}))
vi.mock('@/lib/course-signup-alimtalk',()=>({classSignupDelivery:mock.send}))

beforeEach(()=>{
  vi.clearAllMocks()
  const chain=()=>vi.fn().mockReturnThis()
  mock.from.mockReturnValue({select:chain(),eq:chain(),is:chain(),lte:chain(),in:chain(),order:chain(),limit:chain(),maybeSingle:()=>({data:{class_id:'group'}})})
})
it('does not invoke guardian delivery on QR completion, direct linkage or normal login',()=>{
  for(const file of ['class-signup.ts','direct-portal.ts','[step]/route.ts']){
    expect(readFileSync('src/app/api/auth/course/'+file,'utf8')).not.toMatch(/notifyGuardianSignup|classSignupDelivery|sendCourseSignup|submitCourseAlimtalk/)
  }
})
it('prevents assistants from requesting guardian notices including mixed requests',async()=>{
  mock.staff.mockResolvedValue({teacher:false,classes:[{id:'group'}]})
  await courseSignupReadiness('group','s',['mother'])
  await sendCourseSignup('group','s',['student','father'])
  expect(mock.send).not.toHaveBeenCalled()
})
it('only the teacher can preview and explicitly request notices for selected guardians',async()=>{
  vi.stubEnv('COURSE_REVIEW_TEACHER_ID','teacher')
  try{
    mock.staff.mockResolvedValue({teacher:true,ownerId:'teacher',classes:[{id:'group'}]})
    await sendCourseSignup('unassigned','s',['mother'])
    expect(mock.send).not.toHaveBeenCalled()
    await courseSignupReadiness('group','s',['mother','father'])
    expect(mock.send).toHaveBeenCalledWith('s','group',['mother','father'],{preview:true,retryFailed:false})
    await sendCourseSignup('group','s',['father'])
    expect(mock.send).toHaveBeenLastCalledWith('s','group',['father'],{preview:false,retryFailed:true})
  }finally{vi.unstubAllEnvs()}
})

it('restricts batch operations to teachers and a single selected guardian with an unchanged number',async()=>{
  const {sendSelectedGuardian}=await import('@/components/course/signup-alimtalk-actions')
  vi.stubEnv('COURSE_REVIEW_TEACHER_ID','teacher')
  try{
    mock.staff.mockResolvedValue({teacher:false,classes:[{id:'group'}]})
    await sendSelectedGuardian('group','s','mother','01000001000')
    mock.staff.mockResolvedValue({teacher:true,ownerId:'teacher',classes:[{id:'group'}]})
    await sendSelectedGuardian('all','s','father','')
    expect(mock.send).not.toHaveBeenCalled()
    mock.send.mockResolvedValueOnce({ready:false})
    expect(await sendSelectedGuardian('all','s','mother','01000001000')).toContain('제외')
    expect(mock.send).toHaveBeenCalledWith('s','group',['mother'],{preview:false,retryFailed:true,expectedPhone:'01000001000'})
  }finally{vi.unstubAllEnvs()}
})
