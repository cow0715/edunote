import {koreanKakaoMobile} from './course-kakao-phone'

export type NewStudent={name:string;phone:string;mother_phone:string;father_phone:string;school:string;grade:string}
export type Existing={name:string;phone:string|null}
export const columns=['이름','학생 연락처','어머니 연락처','아버지 연락처','학교','학년']
export function parseRoster(text:string){
  const lines=text.replace(/^\uFEFF/,'').replace(/\r\n?/g,'\n').split('\n')
  const rows:NewStudent[]=[]
  const errors:string[]=[]
  lines.forEach((line,i)=>{
    if(!line.trim())return
    const values=line.split('\t').map(v=>v.trim())
    if(!rows.length&&['이름','학생명'].includes(values[0])&&/연락처|번호/.test(values[1]))return
    if(values.length>6||line.includes('"'))errors.push((i+1)+'행의 열 개수와 줄바꿈을 확인하세요.')
    const [name,phone='',mother_phone='',father_phone='',school='',grade='']=values
    rows.push({name,phone,mother_phone,father_phone,school,grade})
  })
  if(rows.length>100)errors.push('한 번에 최대 100명까지 등록할 수 있습니다.')
  return {rows,errors}
}
export function checkRoster(rows:NewStudent[],previous:Existing[]){
  const phones=new Set(previous.map(r=>koreanKakaoMobile(r.phone)).filter(Boolean))
  const names=new Set(previous.map(r=>r.name.trim().replace(/\s/g,'')))
  const errors:string[]=[],warnings:string[]=[]
  for(const [i,row] of rows.entries()){
    const name=row.name.trim().replace(/\s/g,'')
    const label=(i+1)+'번째 학생'
    if(!name||Object.values(row).some(v=>v.length>200||/[\r\n\t]/.test(v)))errors.push(label+' · 이름과 입력 길이를 확인하세요.')
    for(const [key,title] of [['phone','학생'],['mother_phone','어머니'],['father_phone','아버지']] as const){
      if(row[key]&&!koreanKakaoMobile(row[key]))errors.push(label+' · '+title+' 휴대폰 번호 형식 오류')
    }
    const phone=koreanKakaoMobile(row.phone)
    if(phone&&phones.has(phone))errors.push(label+' · 학생 연락처 중복')
    if(name&&names.has(name))warnings.push(label+' · 동명이인 확인')
    if(!row.phone)warnings.push(label+' · 학생 번호 없음')
    if(phone)phones.add(phone)
    names.add(name)
  }
  return {errors,warnings}
}
