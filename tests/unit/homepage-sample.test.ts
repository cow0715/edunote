import { afterEach, expect, it, vi } from 'vitest'
import { demoAnswers } from '@/components/homepage/studio/demo-types'
import { publicItems, validate } from '@/components/homepage/studio/catalog'
import { sample, sampleAnswers, sampleQuestions, sampleResources } from '@/app/teacher/sample'
import { GET } from '@/app/teacher/samples/[id]/route'

const download = (id: string) => GET(new Request('http://localhost/teacher/samples/' + encodeURIComponent(id)), {
  params: Promise.resolve({ id }),
})
afterEach(() => vi.unstubAllEnvs())

it('uses valid records for one program and two classes per fictional academy', () => {
  expect(new Set(sample.blocks.map(b => b.id)).size).toBe(sample.blocks.length)
  for (const block of sample.blocks) expect(validate(block, sample)).toBe('')
  const visible = publicItems(sample, '2026-12-14')
  expect(visible.filter(item => item.section === 'banner')).toHaveLength(1)
  const academies = visible.filter(item => item.section === 'academy')
  expect(academies).toHaveLength(4)
  for (const academy of academies) {
    expect(academy.fields?.phone).toContain('X')
    const classes = visible.filter(item => item.fields?.academy === academy.id)
    expect(classes).toHaveLength(2)
    for (const c of classes) expect(c.fields?.start).toMatch(/^2027-01-\d\d$/)
  }
  const courses = visible.filter(item => item.section === 'course')
  const books = visible.filter(item => item.section === 'book')
  expect(courses).toHaveLength(3)
  expect(courses.map(item => [item.fields?.book, item.fields?.period]))
    .toEqual(books.map(item => [item.title, item.fields?.period]))
  expect(visible.filter(item => item.section === 'review')).toHaveLength(3)
})

it('only shows consented, published and answered questions on the public demo', () => {
  expect(demoAnswers(sampleQuestions)).toEqual(sampleAnswers)
  const q = { ...sampleQuestions[0], requested_public: true, published: true, answer: '답변', photo: 'private.webp' }
  expect(demoAnswers([q])[0]).not.toHaveProperty('photo')
  expect(demoAnswers([{ ...q, requested_public: false }, { ...q, answer: '  ' }, { ...q, published: false }])).toEqual([])
  const published = sampleQuestions.filter(q => q.requested_public && q.published && q.answer)
  expect(sampleAnswers).toEqual(published.map(({ id, category, title, body, answer }) => ({ id, category, title, body, answer })))
  expect(sampleQuestions.some(q => !q.answer)).toBe(true)
  expect(sampleQuestions.some(q => q.answer && !q.requested_public)).toBe(true)
  expect(sampleQuestions.some(q => q.answer && q.requested_public && !q.published)).toBe(true)
})

it('serves only local, listed teaching samples and does not interpret file paths', async () => {
  vi.stubEnv('NODE_ENV', 'production')
  expect((await download('sample-syntax')).status).toBe(404)
  vi.stubEnv('NODE_ENV', 'development')
  for (const id of ['unknown', 'constructor', '../sample-syntax', 'sample-syntax.html']) {
    expect((await download(id)).status).toBe(404)
  }
})

it('downloads three original worksheets with separate answers and three UTF-8 spreadsheets', async () => {
  vi.stubEnv('NODE_ENV', 'development')
  expect(sampleResources).toHaveLength(6)
  let worksheets = 0
  for (const { fields, title } of sampleResources) {
    const { file, filename } = fields!
    const response = await download(file)
    expect(response.status).toBe(200)
    expect(response.headers.get('Content-Disposition')).toContain(encodeURIComponent(filename))
    expect(response.headers.get('Content-Disposition')).toMatch(/^attachment;/)
    if (filename.endsWith('.html')) {
      worksheets++
      expect(response.headers.get('Content-Type')).toContain('text/html')
      const html = await response.text()
      expect(html).toContain(title)
      expect(html).toContain('정답과 해설')
      expect(html).toContain('break-before:page')
      expect(html).not.toMatch(/<script|<iframe|https?:/i)
    } else {
      expect(response.headers.get('Content-Type')).toContain('text/csv')
      const data = new Uint8Array(await response.arrayBuffer())
      expect(Array.from(data.slice(0, 3))).toEqual([239, 187, 191])
      const rows = new TextDecoder().decode(data).trim().split('\r\n')
      expect(rows).toHaveLength(9)
      expect(rows.every(row => row.split('","').length === rows[0].split('","').length)).toBe(true)
      if (file === 'sample-schedule') expect(rows.join(' ')).toContain('대치')
    }
  }
  expect(worksheets).toBe(3)
})
