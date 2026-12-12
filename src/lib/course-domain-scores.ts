import { EXAM_DOMAIN_ORDER, resolveExamDomain } from './exam-domain'

const courseAliases = new Map<string,string>([
  ['글의 목적','대의파악'], ['함축 의미','빈칸추론'],
  ['안내문/실용문','세부정보'], ['지칭','장문'],
])

export function courseDomainForType(name:string) {
  const type=name.trim()
  if(type.startsWith('장문 ')) return '장문'
  if(type.startsWith('빈칸(')) return '빈칸추론'
  return courseAliases.get(type) ?? EXAM_DOMAIN_ORDER.find(domain=>domain===type) ?? resolveExamDomain(type,null) ?? '기타'
}

export function courseDomainScores(series:ReadonlyArray<{name:string;total:number;misses:number}>) {
  const counts = new Map<string,{correct:number;total:number}>(
    EXAM_DOMAIN_ORDER.map(name=>[name,{correct:0,total:0}])
  )
  for (const row of series) {
    const domain = courseDomainForType(row.name)
    const count = counts.get(domain) ?? {correct:0,total:0}
    count.correct += row.total-row.misses
    count.total += row.total
    counts.set(domain,count)
  }
  return Array.from(counts,([name,{correct,total}])=>({
    name,correct,total,rate:total ? Math.round(100*correct/total) : null,
  }))
}
