import { expect, it } from 'vitest'
import {
  bubbleRadius, classifyMarks, courseOmrLayout, formatMarks, markerSize, markers, mergeOmrScan, type OmrLayout,
} from '@/lib/course-omr'
import { readCourseOmr } from '@/lib/course-omr-reader'
import { courseOmrPrintHtml } from '@/lib/course-omr-print'

const half = courseOmrLayout(12)!
const full = courseOmrLayout(45)!

function photo(layout: OmrLayout, rotate = false, missingCorner = false) {
  const width = rotate ? 960 : 720
  const height = rotate ? 720 : 960
  const pixels = new Uint8Array(width * height).fill(242)
  const scale = 2.8
  for (let j = 0; j < height; j++) for (let i = 0; i < width; i++) {
    const px = rotate ? j : i
    const py = rotate ? 959 - i : j
    // Tilt the sheet, with perspective and a gradient in the paper luminance.
    const k = 1 + (px - 45) * .00008 - (py - 42) * .00005
    const x = (px - 45 - (py - 42) * .042) / scale / k
    const y = (py - 42 + (px - 45) * .027) / scale / k
    const inSquare = (p: { x: number; y: number }, size: number) =>
      Math.abs(p.x - x) <= size / 2 && Math.abs(p.y - y) <= size / 2
    const marker = markers.some((p, index) => (!missingCorner || index !== 3) && inSquare(p, markerSize))
    const code = formatMarks.some((p, index) => layout.code[index] && inSquare(p, 4))
    const filled = layout.rows.slice(0, 4).some((row, rowIndex) => row.bubbles.some((point, choice) => {
      const distance = Math.hypot(point.x - x, point.y - y)
      if (distance >= 2.4 && distance <= bubbleRadius) return true
      if (rowIndex === 0 && choice === 2) return distance < 2.3
      if (rowIndex === 1 && (choice === 1 || choice === 3)) return distance < 2.3
      if (rowIndex === 2 && choice === 4) return distance < 1.22
      return false
    }))
    pixels[j * width + i] = marker || code || filled ? 30 : 230 + Math.floor(12 * (i / width))
  }
  return { width, height, pixels }
}

it('shares exact versioned coordinates for both A4 print layouts', () => {
  expect(half.rows.map(row => row.number)).toEqual(Array.from({ length: 12 }, (_, i) => i + 1))
  expect(full.rows.map(row => row.number)).toEqual(Array.from({ length: 28 }, (_, i) => i + 18))
  for (const layout of [half, full]) {
    const html = courseOmrPrintHtml(layout)
    expect(html).toContain(layout.id)
    expect(html.match(/class="point marker"/g)).toHaveLength(4)
    expect(html.match(/class="point bubble"/g)).toHaveLength(layout.rows.length * 5)
    for (const { number } of layout.rows) expect(html).toContain('>'+number+'</b>')
  }
  expect(courseOmrPrintHtml(full)).not.toContain('>17</b>')
})

it.each([half, full])('reads the $id layout from a rotated photo with perspective', layout => {
  const read = readCourseOmr(photo(layout, true), layout)
  expect(read.ok).toBe(true)
  if (!read.ok) return
  expect(read.scan.slice(0, 4)).toEqual([
    { number: layout.rows[0].number, mark: { kind: 'marked', value: 3 } },
    { number: layout.rows[1].number, mark: { kind: 'multiple' } },
    { number: layout.rows[2].number, mark: { kind: 'uncertain' } },
    { number: layout.rows[3].number, mark: { kind: 'blank' } },
  ])
})

it('rejects other templates and photos missing a corner marker', () => {
  expect(readCourseOmr(photo(full), half)).toEqual({ ok: false, reason: 'layout' })
  expect(readCourseOmr(photo(half, false, true), half)).toEqual({ ok: false, reason: 'markers' })
})

it('flags competing or faint marks and keeps manual answers when merging', () => {
  expect(classifyMarks([0, .8, .42, 0, 0])).toEqual({ kind: 'uncertain' })
  const answers = Array<number>(45).fill(0)
  answers[0] = 5
  answers[17] = 2
  answers[19] = 4
  const result = mergeOmrScan(answers, {}, [
    { number: 18, mark: { kind: 'marked', value: 3 } },
    { number: 19, mark: { kind: 'marked', value: 5 } },
    { number: 20, mark: { kind: 'blank' } },
    { number: 21, mark: { kind: 'multiple' } },
  ])
  expect(result.answers.slice(17, 21)).toEqual([2, 5, 4, 0])
  expect(result.answers[0]).toBe(5)
  expect(result.flags).toEqual({18:'conflict',21:'multiple'})
  expect(answers[18]).toBe(0)
})

