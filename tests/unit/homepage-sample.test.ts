import { expect, it } from 'vitest'
import { demoAnswers } from '@/components/homepage/studio/demo-types'
import { publicItems, validate } from '@/components/homepage/studio/catalog'
import { sample, sampleAnswers, sampleQuestions } from '../fixtures/homepage-data'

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
