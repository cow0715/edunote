import { beforeEach, expect, it, vi } from 'vitest'
import { courseBoard, courseBoardAsset } from '@/app/api/homepage/board/server'

const mocks = vi.hoisted(() => ({service: vi.fn(), student: vi.fn()}))
vi.mock('server-only', () => ({}))
vi.mock('@/lib/course-access', () => ({studentAccount: mocks.student}))
vi.mock('@/lib/supabase/service', () => ({createServiceClient: mocks.service}))

const token = 'ca000000-1234-1234-1234-123456789abc'
const image = 'da000000-1234-1234-1234-123456789abc.webp'
const oldImage = 'ea000000-1234-1234-1234-123456789abc'
const file = 'fa000000-1234-1234-1234-123456789abc.pdf'
const student = {id: 'student', teacher_id: 'teacher', share_token: token, mother_phone: 'contact', father_phone: null}
const active = {
  class_id: 'current', student_id: student.id, joined_at: '2020-01-01', left_at: null,
  'class.teacher_id': 'teacher', 'class.learning_mode': 'csat', 'class.archived_at': null, 'class.teacher.approval_status': 'approved',
}
function row(id: string) {
  return {
    id, teacher_id: 'teacher', scope: 'classes', class_ids: ['current'], parents: true,
    body: {
      id, section: 'notice', visible: true, title: '보강 일정', text: '기존 강의실에서 진행합니다.',
      image, alt: '시간표', photos: [{image: oldImage, alt: '강의실'}],
      fields: {pin: 'yes', category: '수업', file, filename: '보강.pdf', memo: '내부 메모'},
    },
  }
}
const post = row('winter')
const all = {...row('everyone'), class_ids: [], scope: 'all', parents: false}
const download = vi.fn()
const bucket = vi.fn(() => ({download}))
type Row = Record<string, unknown>

// Apply the same query predicates to in-memory fixtures. No Supabase credentials or network.
function setup() {
  const tables: Record<string, Row[]> = {
    student: [student], class_student: [active], homepage_course_post: [post, all],
    homepage_media: [{id: oldImage, data: 'data:image/webp;base64,UklGRg=='}],
  }
  const from = vi.fn((name: string) => {
    let data = tables[name]
    return {
      select() { return this },
      eq(k: string, v: unknown) { data = data.filter(r => r[k] === v); return this },
      is(k: string, v: unknown) { data = data.filter(r => r[k] === v); return this },
      lte(k: string, v: string) { data = data.filter(r => String(r[k]) <= v); return this },
      gt(k: string, v: string) { data = data.filter(r => !!r[k] && String(r[k]) > v); return this },
      maybeSingle() { return {data: data[0] ?? null} },
      then(resolve: (result: {data: Row[]}) => void) { resolve({data}) },
    }
  })
  mocks.service.mockReturnValue({from, storage: {from: bucket}})
  return {tables, from}
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.student.mockResolvedValue(student.id)
  download.mockResolvedValue({data: new Blob(['stored bytes'])})
})

it('rejects missing student sessions and never accepts a client-provided identity', async () => {
  const {from} = setup()
  mocks.student.mockResolvedValue(null)
  expect((await courseBoard()).status).toBe(401)
  expect((await courseBoardAsset(post.id, 'file')).status).toBe(401)
  expect((await courseBoard({studentId: student.id, teacherId: 'teacher', role: 'student'} as never)).status).toBe(401)
  expect(from).not.toHaveBeenCalled()
  expect(bucket).not.toHaveBeenCalled()
})

it.each([
  {student_id: 'someone-else'}, {left_at: '2025-01-01'}, {joined_at: '2999-01-01'},
  {'class.archived_at': '2025-01-01'}, {'class.teacher_id': 'another'}, {'class.teacher.approval_status': 'blocked'},
])('blocks all posts and assets for an invalid enrollment %o', async patch => {
  const {tables} = setup()
  tables.class_student = [{...active, ...patch}]
  expect((await courseBoard()).status).toBe(403)
  expect((await courseBoardAsset(all.id, 'file')).status).toBe(403)
  expect(bucket).not.toHaveBeenCalled()
})

it('checks current enrollment and assigned classes for former school classes too',async()=>{
  const {tables}=setup()
  tables.class_student=[{...active,'class.learning_mode':'legacy'}]
  tables.homepage_course_post=[post,{...row('other'),class_ids:['past']}]
  const response=await courseBoard()
  expect(response.status).toBe(200)
  const text=await response.text()
  expect(text).toContain(post.id)
  expect(text).not.toContain('other')
})

it('returns only visible notices and materials for the current teacher and active classes', async () => {
  const {tables} = setup()
  tables.class_student.push({...active, class_id: 'past', left_at: '2024-01-01'})
  tables.homepage_course_post = [
    post, {...all, body: {...all.body, section: 'resource', fields: {}}},
    {...row('foreign'), teacher_id: 'other'}, {...row('wrong'), class_ids: ['past']},
    {...row('hidden'), body: {...row('hidden').body, visible: false}},
    {...row('review'), body: {...row('review').body, section: 'review'}},
    {...row('bad'), body: post.body}, {...row('open'), scope: 'unknown'},
  ]
  const response = await courseBoard()
  expect(response.headers.get('cache-control')).toContain('no-store')
  const {posts} = await response.json()
  expect(posts).toEqual([{
    id: post.id, section: 'notice', title: post.body.title, text: post.body.text,
    category: '수업', date: '', pinned: true, link: '',
    images: [{asset: 'image-0', alt: '시간표'}, {asset: 'image-1', alt: '강의실'}],
    file: {name: '보강.pdf', type: 'pdf'},
  }, expect.objectContaining({id: all.id, section: 'resource'})])
  for (const privateValue of [image, oldImage, file, token, 'teacher_id', 'class_ids', 'current', '내부 메모']) {
    expect(JSON.stringify(posts)).not.toContain(privateValue)
  }
  expect(bucket).not.toHaveBeenCalled()
})

it('uses the linked guardian session every time and never falls back to a student cookie', async () => {
  setup()
  const canReadReport = vi.fn().mockResolvedValue(true)
  const guardian = {token, canReadReport}
  expect((await courseBoard({...guardian, token: oldImage})).status).toBe(401)
  expect(canReadReport).not.toHaveBeenCalled()
  const {posts} = await (await courseBoard(guardian)).json()
  expect(posts).toEqual([expect.objectContaining({id: post.id})])
  expect(canReadReport).toHaveBeenCalledWith(expect.objectContaining({id: student.id, mother_phone: 'contact'}), true)
  expect((await courseBoardAsset(all.id, 'file', guardian)).status).toBe(404)
  canReadReport.mockResolvedValue(false)
  expect((await courseBoardAsset(post.id, 'file', guardian)).status).toBe(401)
  expect((await courseBoard(guardian)).status).toBe(401)
  expect(mocks.student).not.toHaveBeenCalled()
  expect(bucket).not.toHaveBeenCalled()
})

it('only streams the stored file and image of an authorized post, including legacy images', async () => {
  const {tables} = setup()
  const pdf = await courseBoardAsset(post.id, 'file')
  expect(pdf.headers.get('content-type')).toBe('application/pdf')
  expect(pdf.headers.get('content-disposition')).toContain(encodeURIComponent('보강.pdf'))
  expect(pdf.headers.get('cache-control')).toContain('no-store')
  expect(await pdf.text()).toBe('stored bytes')
  expect(bucket).toHaveBeenCalledWith('homepage-files')
  expect(download).toHaveBeenCalledWith(file)
  const webp = await courseBoardAsset(post.id, 'image-0')
  expect(webp.headers.get('content-type')).toBe('image/webp')
  expect(webp.headers.get('location')).toBeNull()
  expect(bucket).toHaveBeenCalledWith('homepage-images')
  expect(download).toHaveBeenCalledWith(image)
  expect(await (await courseBoardAsset(post.id, 'image-1')).text()).toBe('RIFF')
  tables.homepage_course_post = [{...post, class_ids: ['past']}]
  expect((await courseBoardAsset(post.id, 'image-0')).status).toBe(404)
  tables.class_student = []
  expect((await courseBoardAsset(post.id, 'file')).status).toBe(403)
  expect(download).toHaveBeenCalledTimes(2)
})

it('does not resolve object names received from a client or malformed stored references', async () => {
  const {tables} = setup()
  for (const asset of [file, image, '../file', 'image-2', 'image--1']) {
    expect((await courseBoardAsset(post.id, asset)).status).toBe(404)
  }
  tables.homepage_course_post = [{...post, body: {
    ...post.body, image: '../' + image, photos: [], fields: {file: 'private/' + file},
  }}]
  expect((await courseBoardAsset(post.id, 'file')).status).toBe(404)
  expect((await courseBoardAsset(post.id, 'image-0')).status).toBe(404)
  expect(bucket).not.toHaveBeenCalled()
})

it('serves MP3 as a sanitized attachment and does not expose a storage error', async () => {
  const {tables} = setup()
  tables.homepage_course_post = [{...post, body: {
    ...post.body, fields: {file: file.replace('.pdf', '.mp3'), filename: 'path/voice.mp3'},
  }}]
  const audio = await courseBoardAsset(post.id, 'file')
  expect(audio.headers.get('content-type')).toBe('audio/mpeg')
  expect(audio.headers.get('content-disposition')).toContain(encodeURIComponent('자료.mp3'))
  download.mockResolvedValueOnce({error: new Error(file)})
  const missing = await courseBoardAsset(post.id, 'file')
  expect(missing.status).toBe(503)
  expect(await missing.text()).toBe('')
})
