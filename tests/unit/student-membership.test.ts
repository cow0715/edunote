import { beforeEach, expect, it, vi } from 'vitest'
import { createClient } from '@supabase/supabase-js'
import { courseAction } from '@/app/course/actions'

vi.mock('server-only', () => ({}))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
const access = vi.hoisted(() => ({teacher:true, enrolled:true}))
vi.mock('@/lib/course-access', () => ({
  staffClasses: async () => ({teacher:access.teacher, classes:[{id:'c'}]}),
  activeClasses: async () => access.enrolled ? ['c'] : [],
}))
vi.mock('@/lib/supabase/service', () => ({ createServiceClient: () => db }))

const requests: URL[] = []
const db = createClient('http://localhost:54321','test-key',{global:{fetch: async (input, init) => {
  const url = new URL(String(input))
  expect(init?.method).toBe('DELETE')
  expect(url.pathname).toBe('/rest/v1/course_membership')
  requests.push(url)
  const match = url.searchParams.get('id') === 'eq.m'
  return Response.json(match ? [{id:'m'}] : [])
}}})

function revoke(kind:string, membership='m') {
  const form = new FormData()
  for (const [k,v] of Object.entries({op:'revoke',classId:'c',studentId:'s',membership,kind,inviteExpires:'2027-03-01T00:00:00Z'})) form.set(k,v)
  return courseAction({ok:false,message:''},form)
}
beforeEach(() => {
  requests.length = 0
  access.teacher = access.enrolled = true
})

it('limits each removal to the confirmed membership, student and expected account state', async () => {
  expect((await revoke('invite')).ok).toBe(true)
  expect((await revoke('linked')).ok).toBe(true)
  expect(Object.fromEntries(requests[0].searchParams)).toMatchObject({
    id:'eq.m', student_id:'eq.s', kakao_id:'is.null', invite_expires:'eq.2027-03-01T00:00:00Z',
  })
  expect(Object.fromEntries(requests[1].searchParams)).toMatchObject({id:'eq.m',student_id:'eq.s',kakao_id:'not.is.null'})
  expect((await revoke('invite','stale')).ok).toBe(false)
})

it('rejects assistants, unrecognized operations and students outside the roster before deleting', async () => {
  access.teacher = false
  expect((await revoke('linked')).ok).toBe(false)
  access.teacher = true
  expect((await revoke('other')).ok).toBe(false)
  access.enrolled = false
  expect((await revoke('invite')).ok).toBe(false)
  expect(requests).toHaveLength(0)
})
