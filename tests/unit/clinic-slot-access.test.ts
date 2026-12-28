import {beforeEach,expect,it,vi} from 'vitest'
import {POST} from '@/app/api/clinic/slots/route'
const db=vi.hoisted(()=>({from:vi.fn(),upsert:vi.fn()}))
vi.mock('@/lib/api',()=>({
  getAuth:async()=>({user:{id:'user'},supabase:{from:db.from}}),
  getTeacherId:async()=>'teacher',
  ok:(body:unknown)=>Response.json(body),
  err:(error:string,status=400)=>Response.json({error},{status}),
}))
beforeEach(()=>vi.resetAllMocks())
const slots=['mon','tue','wed','thu','fri','sat','sun'].map(weekday=>({weekday,is_active:weekday==='mon',starts_at:'17:00',ends_at:'18:00'}))
const class_id='00000000-0000-4000-8000-000000000001'
function save(extra:object){
  return POST(new Request('http://local/api/clinic/slots',{method:'POST',body:JSON.stringify({...extra,slots})}))
}
it('does not accept shared timetables even through a legacy request',async()=>{
  for(const payload of [{},{class_id:null},{class_id,use_common:true}])expect((await save(payload)).status).toBe(400)
  expect(db.from).not.toHaveBeenCalled()
})
it('checks class ownership and archive status before saving the week',async()=>{
  const owner={select:vi.fn().mockReturnThis(),eq:vi.fn().mockReturnThis(),is:vi.fn().mockReturnThis(),maybeSingle:vi.fn().mockResolvedValueOnce({data:null}).mockResolvedValue({data:{id:class_id}})}
  db.upsert.mockReturnValue({select:async()=>({data:[]})})
  db.from.mockImplementation(table=>table==='class'?owner:db)
  expect((await save({class_id})).status).toBe(403)
  expect(db.upsert).not.toHaveBeenCalled()
  expect(owner.eq).toHaveBeenCalledWith('teacher_id','teacher')
  expect(owner.is).toHaveBeenCalledWith('archived_at',null)
  expect((await save({class_id})).status).toBe(200)
  expect(db.upsert.mock.calls[0][0]).toEqual(slots.map(slot=>({...slot,class_id,teacher_id:'teacher',use_common:false})))
})
