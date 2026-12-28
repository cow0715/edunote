import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ from: vi.fn() }))
vi.mock('@/lib/api', () => ({
  getAuth: async () => ({ supabase: { from: mocks.from }, user: { id: 'user' } }),
  getTeacherId: async () => 'teacher',
  ok: (body: unknown) => Response.json(body),
  err: (error: string, status = 400) => Response.json({ error }, { status }),
}))
import { GET } from '@/app/api/clinic/sms/route'

function query(data: unknown, error: unknown = null) {
  const result = { data, error }
  return Object.assign(Promise.resolve(result), {
    in: vi.fn().mockReturnThis(), order: vi.fn().mockReturnThis(),
    select: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(),
    is: vi.fn().mockReturnThis(), lte: vi.fn().mockReturnThis(),
    or: vi.fn().mockReturnThis(), maybeSingle: async () => result,
  })
}

function enrollment(id: string, name: string) {
  return { clinic_slot_id:'sun', student_id: id, start_date: '2026-01-01', end_date: null,
    student: { id, name, phone: null, father_phone: null, mother_phone: null } }
}

beforeEach(() => vi.clearAllMocks())

describe('클리닉 문자 재원 확인', () => {
  it('종료되지 않은 클리닉 배정이 있어도 퇴원 학생은 제외한다', async () => {
    const active = query([{ student_id: 'active',class_id:'a' }, { student_id: 'active',class_id:'a' }])
    mocks.from.mockImplementation((table: string) => {
      if (table === 'clinic_slot') return query([{ id: 'sun', class_id:'a', starts_at: '10:00', ends_at: '12:00' }])
      if (table === 'class_student') return active
      return query([enrollment('withdrawn1', '윤병찬'), enrollment('withdrawn2', '진리한'), enrollment('active', '재원학생')])
    })
    const response = await GET(new Request('http://local/api/clinic/sms?date=2026-11-01&class_id=a'))
    expect(response.status).toBe(200)
    expect((await response.json()).messages.map((row: { student_id: string }) => row.student_id)).toEqual(['active'])
    expect(active.eq).toHaveBeenCalledWith('class.teacher_id', 'teacher')
    expect(active.is).toHaveBeenCalledWith('class.archived_at', null)
    expect(active.is).toHaveBeenCalledWith('left_at', null)
  })

  it('같은 날 다른 반 시간과 이전 반 수신자는 포함하지 않는다',async()=>{
    mocks.from.mockImplementation((table:string)=>{
      if(table==='clinic_slot') return query(['a','b','old'].map((id,i)=>({id,class_id:id,starts_at:(10+i)+':00',ends_at:(11+i)+':00'})))
      if(table==='class_student') return query(['a','b'].map(class_id=>({class_id,student_id:'s'})))
      return query(['old','a','b'].map(clinic_slot_id=>({...enrollment('s','학생'),clinic_slot_id})))
    })
    const result=await GET(new Request('http://local/api/clinic/sms?date=2026-11-01&class_id=a'))
    expect((await result.json()).messages).toMatchObject([{student_id:'s',slot_label:'10:00–11:00'}])
  })

  it('반을 고르기 전에는 반과 시간만 반환하고 공통 일정과 연락처는 노출하지 않는다',async()=>{
    mocks.from.mockReturnValue(query([{id:'sun',class_id:'a',class:{name:'기본반'},starts_at:'10:00',ends_at:'11:00'},{id:'old',class_id:null}]))
    const result=await GET(new Request('http://local/api/clinic/sms?date=2026-11-01'))
    expect(await result.json()).toEqual({groups:[{class_id:'a',name:'기본반',time:'10:00–11:00'}]})
    expect(mocks.from).toHaveBeenCalledTimes(1)
  })

  it('재원 조회 실패 시 대상 명단을 반환하지 않는다', async () => {
    mocks.from.mockImplementation((table: string) => {
      if (table === 'clinic_slot') return query([{ id: 'sun', class_id:'a' }])
      if (table === 'class_student') return query(null, { message: 'lookup failed' })
      return query([enrollment('withdrawn', '퇴원학생')])
    })
    const response = await GET(new Request('http://local/api/clinic/sms?date=2026-11-01&class_id=a'))
    expect(response.status).toBe(500)
    expect(await response.json()).toEqual({ error: 'lookup failed' })
  })
})
