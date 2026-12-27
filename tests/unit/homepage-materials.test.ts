import { it, expect } from 'vitest'
import { sample } from '../fixtures/homepage-data'
import { publicItems } from '@/components/homepage/studio/catalog'

const items = publicItems(sample, '2026-12-15')
const courses = items.filter(item => item.section === 'course')

it('uses the current common curriculum at every academy', () => {
  expect(courses.map(course => course.fields?.period)).toEqual(['1–3월', '4–8월', '9월–수능'])
  expect(courses.every(course => !course.fields?.academy)).toBe(true)
})

it.each(courses)('pairs $title with one textbook and a description for the same period', course => {
  const matches = items.filter(item => item.section === 'book' && item.title === course.fields?.book)
  expect(matches).toHaveLength(1)
  expect(matches[0].fields?.period).toBe(course.fields?.period)
  expect(matches[0].text.trim()).toBeTruthy()
  expect(matches[0].image).toBeTruthy()
})
