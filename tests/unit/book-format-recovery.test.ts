import { describe, expect, it } from 'vitest'
import { inventoryBook, nativeBookQuestionText } from '@/lib/book-pdf/inventory'
import { printedBookYears } from '@/lib/book-pdf/academic-year'
import { bookQuestionPageStart, bookSharedRange, findBookSourceLabels } from '@/lib/book-pdf/source-label'
import type { BookPage } from '@/lib/book-pdf/types'

const page = (left: string, right: string, n = 1): BookPage => ({ page: n, left, right, full: left + '\n' + right })
const header = '【수 능 특 강（영어독해연습）\nMini Test ２회 ２６번】'

describe('textbook identity, field and answer formatting', () => {
  it.each([
    [header, 'reading:mini_test:2:26'],
    ['［수능특강 (영어)\n５강 Gateway １번］', '5:gateway:1'],
    ['〔수능완성(유형편) １강 Prac\ntice 2〕', 'suwan:type:1:practice:2'],
    ['[수능완성 실전편 ( ) ５ 회\n４５ 번]', 'suwan:practical:5:45'],
  ])('preserves UTF-16 offsets and exact native text for %s', (raw, key) => {
    const left = raw + '\nA [real] sentence with ① and ②.'
    const hit = findBookSourceLabels(left)[0]
    expect(hit.ref.key).toBe(key)
    expect(left.slice(hit.index, hit.end)).toBe(raw)
    const manifest = inventoryBook([page(left, '［정\n답］：❷\n【해 석】본문 [표시]\n〔풀 이〕해설')], '')
    expect(manifest.errors).toEqual([])
    const unit = manifest.units[0]
    expect(unit.questions[0].printed_answer).toBe(2)
    expect(unit.translation).toBe('본문 [표시]')
    expect(unit.left_text).toBe(left)
    expect(nativeBookQuestionText(unit, key)).toBe(left.slice(raw.length))
  })

  it.each(['【정답 ②】', '[정답：２번]', '［정 답］\n2', '[정답] ❷', '[정답] : ②'])('accepts one explicit printed answer in %s', right => {
    const result = inventoryBook([page(header, right)], '')
    expect(result.errors).toEqual([])
    expect(result.units[0].questions[0].printed_answer).toBe(2)
  })
  it.each(['[정답]12', '[정답]① ②', '[정답]①/②', '[정답] ① 또는 ②', '[정답: ①②] [정답] ③', '【정답:②】③', '[정답]６', '[정 답]', '[정답】②', '본문에서 정답은 ②다'])('holds ambiguous or missing evidence in %s', right => {
    const result = inventoryBook([page(header, right)], '')
    expect(result.errors.join(' ')).toContain('정답')
  })

  it('keeps split shared passages and rejects lost or conflicting source identities', () => {
    const intro = '【２６–\n２８】다음 글을 읽고 답하시오.'
    const next = header.replace('２６', '２７'), last = header.replace('２６', '２８')
    const first = page(intro + '\nShared passage.', '【해석】해석')
    const second = page([header, next, last].join('\n'), '【정답 ①】\n【정답 ③】\n【정답 ⑤】', 2)
    const inventory = (patch: Partial<BookPage>) => inventoryBook([first, { ...second, ...patch }], '')
    expect(inventory({}).errors).toEqual([])
    expect(inventory({}).units[0].questions.map(q => q.printed_answer)).toEqual([1, 3, 5])
    expect(inventory({ left: header + '\n' + last, right: '【정답 ①】\n【정답 ⑤】' }).errors.join('')).toContain('26~28')
    expect(inventory({ right: next + '\n' + second.right }).errors.join('')).toContain('출처')
    expect(inventory({ left: second.left + '\n【수능특강 미확인 1강 2번】' }).errors.join('')).toContain('읽지 못한')
    expect(inventory({ left: second.left.replace(next, last) }).errors.join('')).toContain('중복')
  })

  it('does not turn an independent instruction into a shared group after a line wrap', () => {
    const instruction = '［３１～３４］\n다음 빈칸에 들어갈 말로 가장 적절한 것을 고르시오.'
    expect(bookSharedRange(instruction)).toBeNull()
    expect(bookQuestionPageStart(instruction)).toBe(true)
    expect(bookQuestionPageStart(instruction + '\nA continuing sentence.')).toBe(false)
  })

  it('does not classify a first-page body as a cover when the heading is split', () => {
    const body = { ...page(header, '【정 답】③\n［해 석］\n2023학년도'), metadata_text: '' }
    expect(printedBookYears([body])).toEqual([])
    expect(printedBookYears([{ ...body, metadata_text: '2027학년도 EBS 수능특강 영어' }])).toEqual([2027])
  })
})
