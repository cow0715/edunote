import { beforeEach, expect, it, vi } from 'vitest'
import { boardReader, canReadReport } from '@/lib/parent-access'

const auth = vi.hoisted(() => ({
  cookies: new Map<string, string>(),
  student: vi.fn<() => Promise<string | null>>(),
  from: vi.fn(),
  rpc: vi.fn(),
}))
vi.mock('next/headers', () => ({
  cookies: async () => ({ get: (key: string) => ({ value: auth.cookies.get(key) }) }),
}))
vi.mock('@/lib/course-access', () => ({
  hashToken: (token: string) => 'hash-' + token,
  studentAccount: auth.student,
}))
vi.mock('@/lib/supabase/service', () => ({ createServiceClient: () => ({ from: auth.from, rpc: auth.rpc }) }))

const child = { id: 'a', mother_phone: '010-0000-1111', father_phone: '010-0000-2222' }
const link = { student_id: 'a', kakao_id: 'guardian', relation: 'mother', roster_phone: '01000001111' }

// Filter fixtures by the actual query, including expiry and both sides of the contact link.
function database(links = [link], expiry = '2099-01-01T00:00:00Z') {
  const tables: Record<string, Record<string, string>[]> = {
    course_guardian_session: [{ token_hash: 'hash-valid', kakao_id: 'guardian', expires_at: expiry }],
    course_contact_link: links,
  }
  auth.from.mockImplementation((table: string) => {
    let rows = tables[table]
    return {
      select() { return this },
      eq(key: string, value: string) { rows = rows.filter(r => r[key] === value); return this },
      gt(key: string, value: string) { rows = rows.filter(r => r[key] > value); return this },
      async maybeSingle() { return { data: rows[0] ?? null, error: null } },
      async in(key: string, values: string[]) { return { data: rows.filter(r => values.includes(r[key])), error: null } },
    }
  })
}

beforeEach(() => {
  vi.clearAllMocks()
  auth.rpc.mockResolvedValue({data:null,error:null})
  auth.cookies.clear()
  auth.cookies.set('edunote_ask', 'different-question-account')
  auth.cookies.set('edunote_guardian', 'valid')
  auth.student.mockResolvedValue(null)
  database()
})

it('keeps a linked guardian independent of another question account and scopes reports to the child', async () => {
  expect(await canReadReport(child, true)).toBe(true)
  auth.cookies.set('edunote_ask', 'another-account')
  expect(await canReadReport(child, true)).toBe(true)
  expect(await canReadReport({ ...child, id: 'b' }, true)).toBe(false)
  expect(auth.student).not.toHaveBeenCalled()
})

it('never accepts a question cookie or matching student as guardian authentication', async () => {
  auth.cookies.delete('edunote_guardian')
  expect(await canReadReport(child)).toBe(false)
  auth.student.mockResolvedValue('a')
  expect(await canReadReport(child, true)).toBe(false)
  expect(await canReadReport(child)).toBe(true)
  expect(await canReadReport({ ...child, id: 'b' })).toBe(false)
  expect(auth.from).not.toHaveBeenCalled()
})

it('requires an unexpired guardian session with the same linked account, role and current roster phone', async () => {
  database([link], '2000-01-01T00:00:00Z')
  expect(await canReadReport(child, true)).toBe(false)
  database([])
  expect(await canReadReport(child, true)).toBe(false)
  database([{ ...link, kakao_id: 'another-guardian' }])
  expect(await canReadReport(child, true)).toBe(false)
  database([{ ...link, relation: 'student', roster_phone: '01000002222' }])
  expect(await canReadReport(child, true)).toBe(false)
  database()
  expect(await canReadReport({ ...child, mother_phone: '010-0000-3333' }, true)).toBe(false)
})

it('limits parent board preview to the current student in development',async()=>{
  const own=new Request('https://example.org/api/share/a/board?preview=own')
  auth.cookies.clear()
  auth.student.mockResolvedValue('a')
  try {
    vi.stubEnv('NODE_ENV','development')
    expect(await boardReader(own)(child,true)).toBe(true)
    expect(await boardReader(own)({...child,id:'b'},true)).toBe(false)
    expect(await boardReader(new Request('https://example.org/api/share/a/board'))(child,true)).toBe(false)
    vi.stubEnv('NODE_ENV','production')
    expect(await boardReader(own)(child,true)).toBe(false)
  } finally { vi.unstubAllEnvs() }
})

it('limits the extra guardian role to the registered child of a live guardian session',async()=>{
  database([])
  auth.rpc.mockResolvedValue({data:'a',error:null})
  expect(await canReadReport(child,true)).toBe(true)
  expect(auth.rpc).toHaveBeenCalledWith('portal_test_child',{p_kakao:'guardian'})
  expect(await canReadReport({...child,id:'b'},true)).toBe(false)
  auth.cookies.clear()
  expect(await canReadReport(child,true)).toBe(false)
})
