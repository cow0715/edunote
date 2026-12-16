import type { CourseClassification } from './course-taxonomy'
import { EXAM_DOMAIN_ORDER, resolveExamDomain } from './exam-domain'

const courseAliases = new Map<string,string>([
  ['글의 목적','대의파악'], ['함축 의미','빈칸추론'],
  ['빈칸 추론','빈칸추론'], ['글의 순서','글의 흐름'], ['문장 삽입','글의 흐름'],
  ['듣기','듣기'], ['영어 듣기','듣기'],
  ['안내문/실용문','세부정보'], ['지칭','장문'],
])

// 기존 문자열 전용 시험과 체험용 자료만 과거 별칭을 사용한다.
// 강사가 설정한 이름은 '순서'처럼 옛 별칭과 같아도 그대로 표시한다.
export function courseTypeLabel(value: string | CourseClassification) {
  if (typeof value !== 'string' && (value.categoryName || value.tagId)) return value.type
  const type = (typeof value === 'string' ? value : value.type).trim()
  if (type === '순서' || type === '글의순서') return '글의 순서'
  if (type === '삽입' || type === '문장삽입') return '문장 삽입'
  if (type === '무관문장' || type === '무관 문장') return '무관한 문장'
  if (type === '목적' || type === '글의 목적 파악') return '글의 목적'
  if (type === '심경') return '심경/분위기'
  if (type === '함축의미') return '함축 의미'
  if (type === '실용문') return '안내문/실용문'
  return type
}

export function courseTypeKey(item: CourseClassification) {
  return item.tagId ?? courseTypeLabel(item)
}

export function courseDomainForType(name:string) {
  const type = courseTypeLabel(name)
  if(type === '내용일치/불일치') return '세부정보'
  if(type.startsWith('장문 ') || type.startsWith('장문-')) return '장문'
  if(type.startsWith('빈칸(')) return '빈칸추론'
  return courseAliases.get(type) ?? EXAM_DOMAIN_ORDER.find(domain=>domain===type) ?? resolveExamDomain(type,null) ?? '기타'
}

type DomainInfo = {name: string; categoryId?: string; categoryName?: string}

export function courseDomainKey(row: DomainInfo) {
  return row.categoryId ?? row.categoryName ?? courseDomainForType(row.name)
}

export function courseDomainScores(series: ReadonlyArray<DomainInfo & {total: number; misses: number}>) {
  const counts = new Map<string, {name:string; categoryId?:string; correct:number; total:number}>()
  if (!series.some(row => row.categoryName)) {
    for (const name of EXAM_DOMAIN_ORDER) counts.set(name,{name,correct:0,total:0})
  }
  for (const row of series) {
    const key = courseDomainKey(row)
    const count = counts.get(key) ?? {
      name: row.categoryName ?? courseDomainForType(row.name),
      ...(row.categoryId ? {categoryId:row.categoryId} : {}),
      correct:0, total:0,
    }
    count.correct += row.total - row.misses
    count.total += row.total
    counts.set(key, count)
  }
  return Array.from(counts.values(), row => ({
    ...row, rate:row.total ? Math.round(100 * row.correct / row.total) : null,
  }))
}
