import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { GuideWeekly } from '@/app/guide/guide-weekly'

describe('shared weekly classroom in the public guide', () => {
  it('uses the live student task labels with local-only retry navigation', () => {
    const markup = renderToStaticMarkup(<GuideWeekly parent={false} left={3}/>)
    expect(markup).toContain('오답 복습이 남았어요')
    expect(markup).toContain('3 / 3 제출 완료')
    expect(markup).toContain('91 / 100점')
    expect(markup).toContain('오답 복습률 0%')
    expect(markup).toContain('href="#student/practice"')
    expect(markup).not.toMatch(/\/course\/|\/api\/|<form/)
  })

  it('keeps the guardian report read-only and preserves the first score after a retry', () => {
    const pending = renderToStaticMarkup(<GuideWeekly parent left={2} roundCount={1}/>)
    const done = renderToStaticMarkup(<GuideWeekly parent left={0} roundCount={2}/>)
    expect(pending).toContain('오답 복습률 33%')
    expect(done).toContain('이번 주 학습을 모두 마쳤어요.')
    expect(done).toContain('오답 복습률 100%')
    for (const markup of [pending, done]) {
      expect(markup).toContain('91 / 100점')
      expect(markup).toContain('29 / 30개')
      expect(markup).toContain('5 / 5 완료')
      expect(markup).not.toMatch(/재시험 응시하기|href=|<form/)
    }
  })

  it('only offers outstanding exams in the student exam tab', () => {
    const pending = renderToStaticMarkup(<GuideWeekly parent={false} left={1} roundCount={1} all/>)
    expect(pending).toContain('이번 주 시험을 모두 마쳤어요.')
    expect(pending).not.toMatch(/숙제|단어시험/)
    const done = renderToStaticMarkup(<GuideWeekly parent={false} left={0} all/>)
    expect(done).toContain('이번 주 시험을 모두 마쳤어요.')
    expect(done).not.toContain('href=')
  })
})
