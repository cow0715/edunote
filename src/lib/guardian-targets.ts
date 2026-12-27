import { koreanKakaoMobile } from './course-kakao-phone'
import type { Member } from './notice-center'

export type GuardianTarget = {
  id:string
  name:string
  role:'mother'|'father'
  phone:string
  label:string
}
type Student={id:string;mother_phone:string|null;father_phone:string|null}

export function guardianTargets(rows:Student[],members:Map<string,Member>){
  const targets:GuardianTarget[]=[]
  for(const s of rows){
    const m=members.get(s.id)
    if(!m?.linked || m.status!=='연결 완료'||!m.classIds.length)continue
    for(const g of m.guardians){
      const phone=koreanKakaoMobile(g.role==='mother'?s.mother_phone:s.father_phone)
      if(!g.linked&&phone)targets.push({id:s.id,name:m.name,role:g.role,phone,label:g.label})
    }
  }
  return targets
}

export function uniqueGuardians(rows:GuardianTarget[]){
  const seen=new Set<string>()
  return rows.filter(row=>{
    if(seen.has(row.phone))return false
    seen.add(row.phone)
    return true
  })
}
