import { beforeEach, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'
import { proxy } from '@/proxy'
import { hashToken, sessionCookie } from '@/lib/course-access'
import { parentCookie } from '@/lib/parent-session'
import { GET as studentList } from '@/app/api/share/board/route'
import { GET as studentFile } from '@/app/api/share/board/[id]/[asset]/route'
import { GET as parentList } from '@/app/api/share/[token]/board/route'
import { GET as parentFile } from '@/app/api/share/[token]/board/[id]/[asset]/route'

const mocks = vi.hoisted(() => ({
  cookies: new Map<string, string>(),
  service: vi.fn(),
  download: vi.fn(),
}))
vi.mock('server-only', () => ({}))
vi.mock('next/headers', () => ({ cookies: async () => ({
  get: (key: string) => ({ value: mocks.cookies.get(key) }),
}) }))
vi.mock('@/lib/api', () => ({ getAuth: vi.fn(), getTeacherId: vi.fn() }))
vi.mock('@supabase/ssr', () => ({ createServerClient: () => ({
  auth: { getUser: async () => ({ data: { user: null } }) },
}) }))
vi.mock('@/lib/supabase/service', () => ({ createServiceClient: mocks.service }))

const token = 'ca000000-1234-1234-1234-123456789abc'
const sibling = 'de000000-1234-1234-1234-123456789abc'
const key = 'ee000000-1234-1234-1234-123456789abc'
const future = '2099-01-01'
const past = '2020-01-01'
const base = 'http://localhost/api/share/'
const parent = (child = token) => parentList(
  new Request(base + child + '/board'), { params: Promise.resolve({ token: child }) })
const attachment = (id: string, asset: string, child?: string) => {
  const path = (child ? child + '/' : '') + 'board/' + id + '/' + asset
  const request = new Request(base + path)
  return child
    ? parentFile(request, { params: Promise.resolve({ token: child, id, asset }) })
    : studentFile(request, { params: Promise.resolve({ id, asset }) })
}

function post(id: string, classId: string, parents: boolean, date: string, pin = false) {
  return {
    id, teacher_id: 't', parents,
    scope: classId ? 'classes' : 'all', class_ids: classId ? [classId] : [],
    body: { id, section: 'notice', visible: true, title: id, text: '', image: key + '.webp',
      fields: { file: key + '.mp3', date, pin: pin ? 'yes' : '' } },
  }
}

type Row = Record<string, unknown>
let tables: Record<string, Row[]>

// Exercise the actual Kakao cookie and guardian contact checks with an in-memory data source.
beforeEach(() => {
  mocks.cookies.clear()
  mocks.cookies.set(sessionCookie, 'course')
  mocks.cookies.set(parentCookie, 'guardian')
  mocks.download.mockClear().mockResolvedValue({ data: new Blob(['content']) })
  tables = {
    student: [
      { id: 'a', teacher_id: 't', share_token: token, mother_phone: '010-0000-0210' },
      { id: 'b', teacher_id: 't', share_token: sibling, mother_phone: '010-0000-0211' },
    ],
    course_session: [{ token_hash: hashToken('course'), kakao_id: 's', expires_at: future }],
    course_membership: [{ kakao_id: 's', student_id: 'a' }],
    course_guardian_session: [{ token_hash: hashToken('guardian'), kakao_id: 'g', expires_at: future }],
    course_contact_link: [{ student_id: 'a', kakao_id: 'g', relation: 'mother', roster_phone: '01000000210' }],
    class_student: ['a', 'b'].map(student_id => ({
      student_id, class_id: student_id, joined_at: past, left_at: null,
      'class.teacher_id': 't', 'class.learning_mode': 'csat', 'class.archived_at': null, 'class.teacher.approval_status': 'approved',
    })),
    homepage_course_post: [
      post('practice', 'a', false, '2026-12-14'),
      post('school', '', true, '2026-12-12'),
      post('classroom', 'a', true, '2026-12-10', true),
      post('other', 'b', true, '2026-12-13'),
    ],
  }
  mocks.service.mockReturnValue({
    rpc: async (name:string)=>{
      if(name!=='portal_test_child')throw new Error(name)
      return {data:null,error:null}
    },
    storage: { from: () => ({ download: mocks.download }) },
    from: (name: string) => {
      let data = tables[name]
      return {
        select() { return this },
        eq(k: string, v: unknown) { data = data.filter(r => r[k] === v); return this },
        is(k: string, v: unknown) { return this.eq(k, v) },
        not(k: string, _op: string, v: unknown) { data = data.filter(r => r[k] !== v); return this },
        gt(k: string, v: string) { data = data.filter(r => !!r[k] && String(r[k]) > v); return this },
        lte(k: string, v: string) { data = data.filter(r => String(r[k]) <= v); return this },
        in(k: string, v: unknown[]) { data = data.filter(r => v.includes(r[k])); return this },
        maybeSingle() { return { data: data[0] ?? null } },
        then(resolve: (value: { data: Row[] }) => void) { resolve({ data }) },
      }
    },
  })
})

function check(res: Response, status: number) {
  expect(res.status).toBe(status)
  expect(res.headers.get('cache-control')).toBe('private, no-store')
  expect(res.headers.get('referrer-policy')).toBe('no-referrer')
}

async function ids(res: Response) {
  check(res, 200)
  return (await res.json()).posts.map((item: { id: string }) => item.id)
}

it('lets each board route verify its own session without a staff login', async () => {
  for (const path of ['board', 'board/practice/file', token + '/board', token + '/board/classroom/image-0']) {
    const res = await proxy(new NextRequest(base + path))
    expect(res.headers.get('x-middleware-next')).toBe('1')
  }
})

it('distinguishes both roles on a shared device and the specific child in the report URL', async () => {
  expect(await ids(await studentList())).toEqual(['classroom', 'practice', 'school'])
  expect(await ids(await parent())).toEqual(['classroom', 'school'])
  check(await parent(sibling), 401)
  check(await attachment('practice', 'file', token), 404)
  check(await attachment('classroom', 'file', sibling), 401)
  expect(mocks.download).not.toHaveBeenCalled()
  check(await attachment('practice', 'file'), 200)
  check(await attachment('classroom', 'image-0', token), 200)
  expect(mocks.download.mock.calls).toEqual([[key + '.mp3'], [key + '.webp']])
  tables.course_contact_link.push({ student_id: 'b', kakao_id: 'g', relation: 'mother', roster_phone: '01000000211' })
  expect(await ids(await parent(sibling))).toEqual(['other', 'school'])
  check(await attachment('classroom', 'image-0', sibling), 404)
})

it.each(['logout', 'expired', 'unlinked', 'phone changed'])(
  'rechecks guardian access on every request after %s even when the child is logged in', async reason => {
    check(await parent(), 200)
    if (reason === 'logout') mocks.cookies.delete(parentCookie)
    if (reason === 'expired') tables.course_guardian_session[0].expires_at = past
    if (reason === 'unlinked') tables.course_contact_link = []
    if (reason === 'phone changed') tables.student[0].mother_phone = '010-0000-0220'
    check(await parent(), 401)
    check(await attachment('classroom', 'file', token), 401)
    check(await attachment('classroom', 'image-0', token), 401)
    check(await studentList(), 200)
    expect(mocks.download).not.toHaveBeenCalled()
  },
)

it('revokes old attachments after a class change and retains whole-school posts', async () => {
  check(await attachment('classroom', 'file'), 200)
  tables.class_student[0].class_id = 'b'
  expect(await ids(await studentList())).toEqual(['other', 'school'])
  expect(await ids(await parent())).toEqual(['other', 'school'])
  check(await attachment('classroom', 'file'), 404)
  check(await attachment('classroom', 'image-0', token), 404)
  tables.class_student[0].left_at = past
  check(await parent(), 403)
  check(await studentList(), 403)
  expect(mocks.download).toHaveBeenCalledTimes(1)
})

it('requires a linked student and ignores unrelated sessions', async () => {
  tables.course_membership = []
  check(await studentList(), 401)
  mocks.cookies.delete(sessionCookie)
  check(await studentList(), 401)
  check(await parent(), 200)
  mocks.cookies.delete(parentCookie)
  mocks.cookies.set('edunote_ask', 'ask-only')
  check(await parent(), 401)
  check(await attachment('classroom', 'file'), 401)
  expect(mocks.download).not.toHaveBeenCalled()
})

it('returns a private retryable error when the published board is unavailable', async () => {
  mocks.service.mockImplementationOnce(() => { throw new Error('board unavailable') })
  const answer = await studentList()
  check(answer, 503)
  expect(await answer.text()).toBe('')
})
