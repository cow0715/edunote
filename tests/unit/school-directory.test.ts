import { describe, expect, it } from 'vitest'
import { schoolLabel, schoolSearchText, schoolById, searchSchools, uniqueSchool } from '@/lib/school-directory'
import rows from '@/lib/schools.json'

describe('학생 가입 학교 선택', () => {
  it('학교 이름 일부와 약칭으로 정식 명칭을 찾는다', () => {
    for (const query of ['중앙', '중앙고', '중앙 고등학교']) {
      expect(searchSchools(query).slice(0, 10).map(s => s.name)).toContain('중앙고등학교')
    }
    expect(searchSchools('   ')).toEqual([])
  })

  it('서울 고등학교만 검색하고 초성과 약칭을 지원한다', () => {
    expect(schoolById('B000013113')).toBeUndefined() // 전남 보성고등학교
    expect(searchSchools('ㅂㅅㄱ').map(s => s.name)).toContain('보성고등학교')
    expect(searchSchools('보성')[0].name).toBe('보성고등학교')
    expect(searchSchools('서울여고')[0].name).toBe('서울여자고등학교')
    expect(searchSchools('이대부고')[0].id).toBe('B000013468')
    expect(searchSchools('중학교')).toEqual([])
    expect(uniqueSchool('중앙고등학교')?.name).toBe('중앙고등학교')
  })

  it('ID로만 정식 명칭을 결정한다', () => {
    expect(schoolById('중앙고')).toBeUndefined()
    expect(schoolById('중앙고등학교')).toBeUndefined()
    expect(schoolById('')).toBeUndefined()
    expect(new Set(rows.map(([id]) => id)).size).toBe(rows.length)
    expect(rows.every(([id, name, address]) =>
      id && name.endsWith('고등학교') && address.startsWith('서울특별시 ') && name.length <= 80 && schoolById(id)?.name === name
    )).toBe(true)
  })
})

it('319개 학교의 표시명과 정식 명칭은 같은 ID로 검색된다', () => {
  expect(rows).toHaveLength(319)
  expect(new Set(rows.map(([, name]) => schoolLabel(name))).size).toBe(rows.length)
  for (const [id, name] of rows) {
    const label = schoolLabel(name)!
    expect(searchSchools(label)[0].id).toBe(id)
    expect(searchSchools(name)[0].id).toBe(id)
    expect(schoolSearchText(name)).toContain(label)
  }
})

it('대학 부속학교의 별칭과 초성, 자치구를 지원하고 기존 자유 입력은 보존한다', () => {
  expect(searchSchools('홍대').map(s => s.label)).toEqual(['홍대부고', '홍대부여고'])
  expect(searchSchools('ㅎㄷㅂㄱ').map(s => s.label)).toEqual(expect.arrayContaining(['한대부고', '홍대부고']))
  for (const q of ['홍대부고', '홍익대부고', '성북구 홍대']) {
    expect(searchSchools(q)[0].id).toBe('B000011954')
  }
  expect(searchSchools('이화금란고')[0].label).toBe('이대부고')
  expect(schoolSearchText('중대부고')).toContain('중앙대부고')
  expect(schoolLabel('숭문중')).toBe('숭문중')
})
