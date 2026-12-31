vi.mock('server-only',()=>({}))
import { expect, it, vi } from 'vitest'
import { NoticePage } from '@/components/course/notice-page'
import type { Held } from '@/lib/notice-center'

const { owner } = vi.hoisted(() => ({ owner: vi.fn() }))
vi.mock('@/components/course/notice-data', () => ({ noticeOwner: owner }))
vi.mock('@/components/course/notice-center', () => ({ NoticeCenter: () => null }))

it('keeps the original vocabulary event once with its actionable status, including for students with the same name', async () => {
  const created_at = '2026-12-14T05:00:00Z'
  const held = { class_id: 'c', student_id: 's', kind: 'vocab', event_key: 'test:1', detail: '3주차 · 오답 2개', created_at }
  const notice = { student_id: 's', test_id: 'test', round_number: 1, delivery_status: 'no_phone', created_at }
  const rows: Record<string, unknown[]> = {
    student: [{ id: 's', name: '가상학생' }, { id: 'other', name: '가상학생' }],
    week: [{ id: 'w', class_id: 'c' }],
    vocab_test: [{ id: 'test', week_id: 'w' }, { id: 'old', week_id: 'w' }],
    course_homework_notice: [{id:'hw',status:'failed'}],
    course_attempt: [{exam_id:'exam',student_id:'s',retry_count:2,retry_notice:'unknown'}],
    course_notice_hold: [
      { ...held,id:'blocked',kind:'blocked',event_key:'attendance:a:0:father',blocked_reason:'unregistered',detail:'등원 · 아버지' },
      { ...held,id:'homework-failure',kind:'homework',event_key:'hw' },
      { ...held,id:'mock-unknown',kind:'mock',event_key:'exam:2' },
      { ...held, id: 'matched' },
      { ...held, id: 'different-round', event_key: 'test:2' },
      { ...held, id: 'different-student', student_id: 'other' },
      { ...held, id: 'different-class', class_id: 'd' },
      { ...held, id: 'different-kind', kind: 'mock' },
    ],
    course_vocab_retry_notice: [notice, { ...notice, test_id: 'old', delivery_status: 'delivered' }],
  }
  const projections:string[]=[]
  const db = {
    from: (table: string) => ({
      data: rows[table] ?? [],
      error: null as {code:string}|null,
      select(fields: string) {
        if (table === 'course_vocab_retry_notice') expect(fields.split(',')).toContain('round_number')
        if (table === 'course_notice_hold') {
          projections.push(fields)
          expect(fields.split(',')).toContain('event_key')
          if(fields.includes('lesson_status'))this.error={code:'42703'}
        }
        return this
      },
      gte(){return this},lte(){return this},maybeSingle(){return {data:null,error:null}},
      range(start:number,end:number){return {...this,data:this.data.slice(start,end+1)}},
      eq() { return this }, order() { return this }, limit() { return this },
      in() { return this }, not() { return this }, returns() { return this },
    }),
  }
  owner.mockResolvedValue({ db, classes: [{ id: 'c' }, { id: 'd' }], teacher: 'teacher' })
  const page = await NoticePage({ showHistory: true })
  expect(projections).toEqual([expect.stringContaining('lesson_status'),expect.not.stringContaining('lesson_status')])
  const history: Held[] = page.props.history
  expect(history).toHaveLength(8)
  expect(history.find(h=>h.id==='blocked')).toMatchObject({status:'blocked',reason:'미발송 · 미가입',detail:'등원 · 아버지'})
  expect(history.find(h=>h.id==='homework-failure')).toMatchObject({studentId:'s',status:'failed'})
  expect(history.find(h=>h.id==='mock-unknown')).toMatchObject({studentId:'s',status:'unknown'})
  expect(history.filter(row => row.status === 'no_phone')).toEqual([
    expect.objectContaining({ id: 'matched', studentId: 's', classId: 'c', detail: held.detail, date: held.created_at }),
  ])
  expect(history.filter(row => row.status === '승인 대기')).toHaveLength(3)
  expect(history.some(row=>row.id==='different-kind')).toBe(false)
  rows.message_log=Array.from({length:501},(_,i)=>({id:'x'+i,sent_at:created_at,status:'sent',student_id:'s',week:null}))
  const history2:Held[]=(await NoticePage({showHistory:true})).props.history
  expect(history2.filter(h=>h.kind==='sms')).toHaveLength(501)
  expect(history.find(row => row.status === 'delivered')).toMatchObject({ studentId: 's', detail: '기존 단어 재시험' })
})

it('passes signup state and receipt separately without leaking the provider ID or phone to the client',async()=>{
  const rows:Record<string,unknown[]>={
    student:[{id:'s',name:'가상 학생',mother_phone:'01000000001',father_phone:'01000000002'}],
    course_notice_hold:['mother','father'].map(role=>({id:role,class_id:'c',student_id:'s',kind:'invite',
      event_key:'signup-v1:'+role,detail:'delivered|'+role+' · 가입 안내 · hidden-id',created_at:'2026-12-27T05:00:00Z'})),
    course_contact_link:[{student_id:'s',relation:'mother',roster_phone:'01000000001',kakao_id:'private-account'}],
  }
  const chain=()=>vi.fn().mockReturnThis()
  const db={from:(table:string)=>({data:rows[table]??[],select:chain(),eq:chain(),in:chain(),not:chain(),order:chain(),gte:chain(),lte:chain(),range:chain(),maybeSingle:()=>({data:null,error:null}),limit:chain(),returns:chain()})}
  owner.mockResolvedValue({db,classes:[{id:'c'}],teacher:'teacher'})
  const page=await NoticePage({showHistory:true})
  expect(page.props.history).toMatchObject([
    {status:'delivered',account:'가입 완료'},{status:'delivered',account:'미가입'},
  ])
  expect(JSON.stringify(page.props)).not.toMatch(/hidden-id|0100000000|private-account/)
})
