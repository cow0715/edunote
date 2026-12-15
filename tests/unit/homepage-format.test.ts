import { expect, it } from 'vitest'
import { editorDoc, pieces, serialize } from '../../src/components/homepage/studio/format'

it('preserves existing Korean text, whitespace and literal bullet characters', () => {
  const text = '가　나\n\n• 공지\n'
  expect(serialize(editorDoc({ text }))).toEqual({ text })
})
it('round trips lists, combined marks and links without storing HTML', () => {
  const body = { text: '안내\n• 신청\n• 수업', formats: [
    { from: 3, to: 5, bullet: true },
    { from: 5, to: 7, bold: true, accent: true, href: 'https://example.com/' },
    { from: 8, to: 10, bullet: true },
  ] }
  expect(serialize(editorDoc(body))).toEqual(body)
  expect(pieces(body, 6, 8).map(p => p.value)).toEqual(['청', '\n'])
})
it('drops unsafe link marks but keeps their text', () => {
  expect(serialize(editorDoc({ text: '신청', formats: [{ from: 0, to: 2, href: 'javascript:alert(1)' }] }))).toEqual({ text: '신청' })
})
