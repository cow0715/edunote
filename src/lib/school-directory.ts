// 한국교육시설안전원 전국초중등학교위치표준데이터 (2026-10-01)
// https://www.data.go.kr/data/15021148/standard.do — 서울 소재 운영 고등학교
import rows from './schools.json'

// 첫 항목은 표시명, 나머지는 검색 전용. 정식 명칭과 ID는 원본 목록을 유지한다.
const aliases: Record<string, string[]> = {
  B000011940: ['건대부고', '건국대부고', '건대부속고'],
  B000011955: ['고대부고', '고려대부고', '고대부속고'],
  B000011355: ['단대소고', '단대소프트웨어고', '단국대소프트웨어고', '단대SW고'],
  B000012067: ['단대부고', '단국대부고', '단대부속고'],
  B000011938: ['동대부가람고', '동국대부속가람고', '동국대가람고', '가람고'],
  B000011942: ['동대부고', '동국대부고', '동대부속고'],
  B000011923: ['상명대부여고', '상명부여고', '상명사대부여고', '상명여고'],
  B000011952: ['서울사대부고', '서울대부고', '사대부고', '서울대부설고'],
  B000011308: ['이화미디어고', '이대미디어고', '이대병설미디어고'],
  B000013468: ['이대부고', '이대부속고', '이화금란고', '이화여대부고', '이대부속이화금란고'],
  B000012072: ['중대부고', '중앙대부고', '중대부속고'],
  B000013452: ['한대부고', '한양대부고', '한대부속고'],
  B000011954: ['홍대부고', '홍익대부고', '홍대부속고', '홍익대부속고'],
  B000011998: ['홍대부여고', '홍익대부여고', '홍대여고', '홍익여고', '홍대부속여고'],
  B000013446: ['동성고', '서울동성고'],
}

const consonants = 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ'
function initials(value: string) {
  return value.replace(/[가-힣]/g, ch => consonants[Math.floor((ch.charCodeAt(0) - 0xac00) / 588)])
}

export type School = { id: string; name: string; address: string; label: string }

const schools = rows.map(([id, name, address]) => {
  const base = name.replace(/고등학교$/, '')
  const short = base.replace(/여자$/, '여').replace(/외국어$/, '외').replace(/공업$/, '공')
    .replace(/여자상업$/, '여상').replace(/예술$/, '예').replace(/^(서울|한성|세종)과학$/, '$1과').replace(/체육$/, '체') + '고'
  const label = aliases[id]?.[0] ?? (base === '서울공연예술' ? '서울공연예고' : base === '이화여자외국어' ? '이화외고' : short)
  const keys = new Set([label, name, base, base + '고', short, ...(aliases[id] ?? [])])
  if (base === '서울공연예술') keys.add('서공예')
  if (base === '선린인터넷') keys.add('선린고')
  if (base === '서울여자상업') keys.add('서울여상')
  if (base === '일신여자상업') keys.add('일신여상')
  if (base.includes('대학교')) keys.add(base.replace('대학교사범대학', '대').replace('대학교','대') + '고')
  const terms = [...keys].map(key => key.toLowerCase())
  const sounds = terms.map(initials)
  const searchText = [...terms, ...sounds].join(' ')
  return { id, name, address, label, terms, initials: sounds, searchText, district: address.split(' ')[1] }
})
const byId = new Map(schools.map(school => [school.id, school]))
const byName = new Map(schools.map(school => [school.name, school]))

const byLabel = new Map(schools.map(school => [school.label, school]))

export function schoolById(id: string) {
  return byId.get(id)
}

export function uniqueSchool(name: string) {
  return byName.get(name)
}

export function schoolLabel(name?: string | null) {
  return name ? byName.get(name)?.label ?? name : name
}

export function schoolSearchText(name?: string | null) {
  if (!name) return ''
  return (byName.get(name) ?? byLabel.get(name))?.searchText ?? name
}

export function searchSchools(query: string): School[] {
  const compact = query.normalize('NFC').replace(/\s/g, '').toLowerCase()
  if (!compact) return []
  const buckets: School[][] = [[], [], [], []]
  const useInitials = /^[ㄱ-ㅎ]+$/.test(compact)
  for (const school of schools) {
    const keys = useInitials ? school.initials : school.terms
    if (keys.includes(compact)) buckets[0].push(school)
    else if (keys.some(key => key.startsWith(compact))) buckets[1].push(school)
    else if (keys.some(key => key.includes(compact))) buckets[2].push(school)
    else if (school.district.startsWith(compact) ||
      (compact.startsWith(school.district) && keys.some(key => key.includes(compact.slice(school.district.length))))) {
      buckets[3].push(school)
    }
  }
  return buckets.flat()
}
