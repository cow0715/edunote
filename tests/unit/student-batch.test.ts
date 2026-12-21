import {it,expect} from 'vitest'
import {parseRoster,checkRoster} from '@/lib/student-batch'
it('allows siblings and warns for homonyms',()=>{
  const {rows}=parseRoster('이름\t번호\r\n김\t01011112222\t01011113333\n김\t01011114444\t01011113333')
  expect(rows).toHaveLength(2)
  expect(checkRoster(rows,[])).toEqual({errors:[],warnings:['2번째 학생 · 동명이인 확인']})
  expect(checkRoster(rows,[{name:'박',phone:'010-1111-2222'}]).errors).toHaveLength(1)
  expect(checkRoster([...rows,...rows],[]).errors).toHaveLength(2)
})
it('flags malformed rows, missing phones and oversized pastes',()=>{
  expect(parseRoster('김\n'.repeat(101)).errors.length).toBe(1)
  expect(checkRoster(parseRoster('학생\t123').rows,[]).errors.length).toBe(1)
  expect(checkRoster(parseRoster('학생').rows,[]).warnings.length).toBe(1)
})
