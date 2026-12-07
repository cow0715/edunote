import { describe, expect, it } from 'vitest'
import { readWeekQuestionPage } from '@/lib/week-question-layout'
import { findWeekQuestionHeadings } from '@/lib/week-question-inventory'

const width = 600
function line(str: string, x: number, y: number, lineWidth = 200) {
  return { str, x, y, width: lineWidth, height: 12, bold: false, underline: false }
}

describe('weekly exam page reading order', () => {
  it('reads a one-column page top to bottom', () => {
    const page = readWeekQuestionPage([
      line('2. 다음 문제를 푸시오.', 44, 450, 350),
      line('시험 제목', 185, 710, 220),
      line('1. 다음 글을 읽으시오.', 40, 670, 400),
      line('같은 단의 본문입니다.', 55, 640, 440),
    ], 1, width)
    expect(page.layout).toBe('single')
    expect(findWeekQuestionHeadings(page.lines)).toEqual(['general:1', 'general:2'])
  })

  it('reads both columns in order even when the first question is below the right column headings', () => {
    const page = readWeekQuestionPage([
      line('시험지 표지 안내', 40, 750, 500),
      line('2. 다음 문제를 푸시오.', 310, 650),
      line('왼쪽 단의 지문 첫 줄', 40, 634),
      line('오른쪽 단의 지문 첫 줄', 310, 617),
      line('왼쪽 단의 지문 다음 줄', 42, 605, 270),
      line('3. 다음 문제를 푸시오.', 314, 590),
      line('왼쪽 단의 지문 끝', 40, 576),
      line('1. 다음 문제를 푸시오.', 40, 550),
      line('오른쪽 단의 보기', 308, 530),
      line('시험지 하단 안내', 40, 480, 520),
    ], 1, width)
    expect(page.layout).toBe('double')
    expect(page.lines[0]).toBe('시험지 표지 안내')
    expect(page.lines.at(-1)).toBe('시험지 하단 안내')
    expect(findWeekQuestionHeadings(page.lines)).toEqual(['general:1', 'general:2', 'general:3'])
  })

  it('defers a full-width block that interrupts a two-column layout', () => {
    const page = readWeekQuestionPage([
      line('왼쪽 위 본문', 40, 665), line('2. 오른쪽 위 문제', 310, 660),
      line('왼쪽 위 다음 줄', 40, 637), line('오른쪽 위 본문', 310, 632),
      line('전체 너비를 쓰는 공통 지문', 40, 615, 520),
      line('1. 왼쪽 아래 문제', 40, 587), line('오른쪽 아래 본문', 310, 582),
      line('왼쪽 아래 다음 줄', 40, 560), line('오른쪽 마지막 본문', 310, 555),
    ], 2, width)
    expect(page.layout).toBe('ambiguous')
    expect(findWeekQuestionHeadings(page.lines)).toEqual(['general:2', 'general:1'])
  })
})
