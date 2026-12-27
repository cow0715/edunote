// 한국교육시설안전원 전국초중등학교위치표준데이터 (2026-10-01)
// https://www.data.go.kr/data/15021148/standard.do
// 운영 중인 서울특별시 고등학교의 학교ID, 학교명, 소재지도로명주소
import rows from './schools.json'

const initials = 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ'

export type School = { id: string; name: string; address: string }
const schools = rows.map(([id, name, address]) => ({
  id, name, address,
  alias: id === 'B000013468' ? '이대부고' : name.replace(/여자고등학교$/, '여고').replace(/고등학교$/, '고'),
  short: name.replace(/고등학교$/, ''),
  initials: name.replace(/[가-힣]/g, ch => initials[Math.floor((ch.charCodeAt(0) - 0xac00) / 588)]),
}))
const byId = new Map(schools.map(school => [school.id, school]))

export function schoolById(id: string) {
  return byId.get(id)
}

export function uniqueSchool(name: string) {
  const matches = schools.filter(school => school.name === name)
  return matches.length === 1 ? matches[0] : undefined
}

export function searchSchools(query: string): School[] {
  const compact = query.normalize('NFC').replace(/\s/g, '')
  if (!compact) return []
  const exact: School[] = []
  const prefixes: School[] = []
  const partial: School[] = []
  const useInitials = /^[ㄱ-ㅎ]+$/.test(compact)
  for (const school of schools) {
    const key = useInitials ? school.initials : school.name
    if (compact === school.short || compact === school.alias || compact === school.short + '고' || compact === school.name) {
      exact.push(school)
    } else if (key.startsWith(compact) || school.alias.startsWith(compact)) {
      prefixes.push(school)
    } else if (key.includes(compact) || school.alias.includes(compact)) {
      partial.push(school)
    }
  }
  return exact.concat(prefixes, partial)
}
