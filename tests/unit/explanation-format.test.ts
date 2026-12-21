import { describe, expect, it } from 'vitest'
import { formatExplanation } from '@/lib/explanation-format'

describe('explanation display formatting', () => {
  it('separates inline AI supplements into a titled paragraph', () => {
    expect(formatExplanation('원문 풀이. [AI 보완 풀이] 추가 근거.'))
      .toBe('원문 풀이. \n\n**AI 보완 풀이**\n추가 근거.')
    expect(formatExplanation('diversity 다양성 [AI 보완 어휘] cuisine 요리'))
      .toContain('\n\n**AI 보완 어휘**\ncuisine 요리')
  })

  it('unwraps long PDF lines while preserving greetings and paragraph breaks', () => {
    const line = '우리 학교는 다양한 문화와 전통을 함께 나누는 프로젝트를 소개합니다.'
    expect(formatExplanation(`학부모님께\r\n${line}\r\n여름에 함께해 주세요.\r\n\r\n교장 드림`))
      .toBe(`학부모님께\n${line} 여름에 함께해 주세요.\n\n교장 드림`)
  })
})
