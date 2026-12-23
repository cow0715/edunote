import {beforeEach,expect,it,vi} from 'vitest'
import {manageAssistant} from '@/app/(admin)/assistants/actions'
import {staffClasses} from '@/lib/course-access'

const mocks=vi.hoisted(()=>({user:vi.fn(),createUser:vi.fn(),deleteUser:vi.fn(),insert:vi.fn(),eq:vi.fn(),assigned:vi.fn(),classes:vi.fn()}))
vi.mock('server-only',()=>({}))
vi.mock('next/cache',()=>({revalidatePath:vi.fn()}))
vi.mock('@/lib/api',()=>({getAuth:async()=>({user:mocks.user()}),getTeacherId:async()=>'owner'}))
vi.mock('@/lib/supabase/service',()=>({createServiceClient:()=>({
  auth:{admin:{createUser:mocks.createUser,deleteUser:mocks.deleteUser}},
  from:(name:string)=>({
    select(){return this},is(){return this},order(){return this},
    eq(key:string,value:string){mocks.eq(name,key,value);return this},
    maybeSingle:mocks.assigned,insert:mocks.insert,
    in:mocks.classes,
    data:[{id:'own'}]
  })
})}))
beforeEach(()=>{
  vi.clearAllMocks()
  mocks.user.mockReturnValue({id:'teacher'})
  mocks.createUser.mockResolvedValue({data:{user:{id:'uid'}}})
  mocks.insert.mockResolvedValue({})
  mocks.deleteUser.mockResolvedValue({})
})
function issue(group='own'){
  const form=new FormData()
  form.set('email','Assistant@example.org')
  form.set('name','조교')
  form.set('classId',group)
  return manageAssistant({ok:false,message:''},form)
}
it('issues an email password without a phone, storing only the assignment',async()=>{
  const result=await issue()
  expect(result.password).toHaveLength(28)
  expect(mocks.createUser).toHaveBeenCalledWith(expect.objectContaining({app_metadata:{assistant:true},password:result.password}))
  expect(mocks.insert).toHaveBeenCalledWith({name:'조교',email:'assistant@example.org',auth_id:'uid',teacher_id:'owner',class_ids:['own']})
})
it('never grants access to a pre-existing email or a foreign class',async()=>{
  expect((await issue('foreign')).ok).toBe(false)
  expect(mocks.createUser).not.toHaveBeenCalled()
  mocks.createUser.mockResolvedValue({error:{code:'duplicate'}})
  expect((await issue()).ok).toBe(false)
  expect(mocks.insert).not.toHaveBeenCalled()
  expect(mocks.deleteUser).not.toHaveBeenCalled()
})
it('cleans up a new login when assignment fails',async()=>{
  mocks.insert.mockResolvedValue({error:{}})
  expect((await issue()).ok).toBe(false)
  expect(mocks.deleteUser).toHaveBeenCalledWith('uid')
})
it('only accepts assigned classes still owned by the issuing teacher and respects revocation',async()=>{
  mocks.user.mockReturnValue({id:'uid',app_metadata:{assistant:true}})
  mocks.assigned.mockResolvedValue({data:{teacher_id:'owner',class_ids:['own']}})
  mocks.classes.mockResolvedValue({data:[{id:'own'}]})
  expect((await staffClasses(true)).classes).toEqual([{id:'own'}])
  expect(mocks.eq).toHaveBeenCalledWith('assistant_account','auth_id','uid')
  expect(mocks.eq).toHaveBeenCalledWith('class','teacher_id','owner')
  expect(mocks.classes).toHaveBeenCalledWith('id',['own'])
  expect((await issue()).ok).toBe(false)
  mocks.assigned.mockResolvedValue({data:{teacher_id:'owner',class_ids:[]}})
  expect((await staffClasses(true)).classes).toEqual([])
})
