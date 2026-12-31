import {directPortalEnabled} from '@/lib/direct-portal'
import {directLink,videoTemplate} from './talk-destinations'
import {listItems,presets} from './talk-presets'
import { koreanKakaoMobile } from './course-kakao-phone'

export const events={
 invite:['가입 안내','초대 준비','카카오계정을 연결하고 ‘내 수업’에서 이번 주 시험과 숙제를 확인해 주시기 바랍니다.'],
 homework:['숙제 미완료','조교 입력','미완료 숙제를 확인해 주시기 바랍니다.'],
 check:['숙제 재확인','재확인 기록','숙제 재확인 결과를 확인해 주시기 바랍니다.'],
 again:['숙제 재재확인','재재확인 기록','아직 완료되지 않은 숙제가 있습니다.'],
 mock:['모의고사 재시험','오답 발생','모의고사 오답을 다시 풀어 주시기 바랍니다.'],
 vocab:['단어 재시험','오답 발생','틀린 단어를 다시 풀어 주시기 바랍니다.'],
 overdue:['재시험 미응시','마감 전','남은 재시험에 응시해 주시기 바랍니다.'],
 absent:['결석 안내','결석 처리','결석이 기록되었습니다. 보강 안내를 확인해 주시기 바랍니다.'],
 material:['수업 자료','자료 등록','수업 자료가 등록되었습니다.'],
 makeup:['보강 영상','링크 등록','보강 영상이 등록되었습니다.'],
 answer:['질문 답변','답변 등록','질문에 답변이 등록되었습니다.'],
 weekly:['주간 학습 리포트','매주','이번 주 학습 결과를 확인해 주시기 바랍니다.'],
} as const
export type Kind=keyof typeof events
export const kinds=Object.keys(events) as Kind[]
export type Rule={listLabels?:string[];retryDays?:number;retryTime?:string;format?:'image'|'title'|'list'|'plain';headline?:string;buttonLabel?:string;buttonUrl?:string;student:boolean;parent:boolean;time:string;text:string;template:string}
export type SignupButton={label:string;url:string}
export type Config={signupButtons?:Partial<Record<'invite'|'guardian',SignupButton>>;categories?:Partial<Record<Kind|'guardian',string>>;sms?:SignupText;parentInvite:string;parentTemplate:string;quiet:boolean;fallback:boolean;weekday:number;rules:Record<Kind,Rule>}
export function validSignupButton(button:SignupButton){
  return !!button&&typeof button.label==='string'&&button.label.trim().length>0&&button.label.length<=14&&
    !/[{}]/.test(button.label)&&typeof button.url==='string'&&button.url.length<=300&&!!directLink(button.url)
}
export function defaults():Config{
  const rules={} as Config['rules']
  for(const k of kinds)rules[k]={student:!['weekly','absent','mock'].includes(k),parent:['again','absent','weekly'].includes(k),time:k==='weekly'||k==='overdue'?'18:00':'',template:'',
    text:'[추지혜영어] '+events[k][0]+'\n#{학생명} 학생, '+events[k][2]}
  rules.invite.text=presets.invite.body
  for(const key of ['homework','vocab','mock','material','weekly','absent','makeup','again','overdue','check','answer'] as const){
    const preset=presets[key]
    rules[key]={...rules[key],text:preset.body,format:preset.format,headline:preset.title,buttonLabel:preset.button,buttonUrl:'#{이동경로}'}
  }
  return {parentInvite:presets.guardian.body,parentTemplate:'',quiet:true,fallback:false,weekday:0,rules}
}
export function validConfig(x:Config){
  return !!x&&(!x.signupButtons||Object.entries(x.signupButtons).every(([key,button])=>(key==='invite'||key==='guardian')&&validSignupButton(button)))&&(!x.categories||Object.entries(x.categories).every(([k,v])=>(k==='guardian'||Object.hasOwn(events,k))&&typeof v==='string'&&/^(?:\d{6})?$/.test(v)))&&(!x.sms||[x.sms.student,x.sms.parent].every(t=>typeof t==='string'&&!!t.trim()&&t.length<=200))&&typeof x.parentInvite==='string'&&!!x.parentInvite.trim()&&x.parentInvite.length<=1000&&typeof x.parentTemplate==='string'&&/^[a-zA-Z0-9_-]{0,80}$/.test(x.parentTemplate)&&typeof x.quiet==='boolean'&&typeof x.fallback==='boolean'&&Number.isInteger(x.weekday)&&x.weekday>=0&&x.weekday<=6&&kinds.every(k=>{
    const r=x.rules?.[k]
    if(!r||r.listLabels!==undefined&&!listItems(k,r.listLabels).length)return false
    if(r.retryDays!==undefined&&(!Number.isInteger(r.retryDays)||r.retryDays<0||r.retryDays>30))return false
    if(r.retryTime!==undefined&&(typeof r.retryTime!=='string'||!/^([01]\d|2[0-3]):[0-5]\d$/.test(r.retryTime)))return false
    return (!r.format||['image','title','list','plain'].includes(r.format))&&[r.headline,r.buttonLabel].every(t=>t===undefined||typeof t==='string'&&t.length<=30)
      &&!!r.buttonLabel===!!r.buttonUrl&&(!r.buttonUrl||r.buttonUrl==='#{이동경로}'||typeof r.buttonUrl==='string'&&r.buttonUrl.length<=500&&(!!directLink(r.buttonUrl)||k==='makeup'&&r.buttonUrl===videoTemplate))
      &&typeof r.parent==='boolean'&&typeof r.student==='boolean'&&typeof r.text==='string'&&r.text.trim().length>0&&r.text.length<=1000&&
      typeof r.time==='string'&&(!r.time||/^([01]\d|2[0-3]):[0-5]\d$/.test(r.time))&&typeof r.template==='string'&&/^[a-zA-Z0-9_-]{0,80}$/.test(r.template)
  })
}
export function studentStatus(raw:string|null,linked:boolean,verified:string|null,duplicate:boolean){
  const phone=koreanKakaoMobile(raw)
  if(!phone)return '번호 없음'
  if(duplicate)return '번호 중복'
  if(!linked)return '미가입'
  if(!verified)return '동의 필요'
  return phone===koreanKakaoMobile(verified)?'연결 완료':'번호 불일치'
}
export function maskPhone(raw:string|null){
  const phone=koreanKakaoMobile(raw)
  return phone?phone.slice(0,3)+'-****-'+phone.slice(-4):'미등록'
}
export type Member={membership?:{id:string;inviteExpires:string|null};classIds:string[];guardians:ReturnType<typeof guardianContacts>;confirmed:boolean;linked:boolean;id:string;name:string;status:string;phone:string;verified:string;parents:string[];invited:boolean}
export type Held={group?:string;account?:'가입 완료'|'미가입'|'가입 확인 필요'|'번호 변경 · 확인 필요';reason?:string;studentId?:string;classId:string;id:string;name:string;kind:Kind | "sms" | "blocked" | "arrival" | "correction";detail:string;date:string;status:string}
export function plannedTime(config:Config,kind:Kind,time:Date){
  const kst=new Date(time.getTime()+9*3600000)
  const rule=config.rules[kind]
  if(rule.time){
    const [h,m]=rule.time.split(':').map(Number)
    kst.setUTCHours(h,m,0,0)
    if(kind==='weekly')kst.setUTCDate(kst.getUTCDate()+(config.weekday-kst.getUTCDay()+7)%7)
    if(kst.getTime()<time.getTime()+9*3600000)kst.setUTCDate(kst.getUTCDate()+(kind==='weekly'?7:1))
  }
  if(config.quiet&&(kst.getUTCHours()<8||kst.getUTCHours()>=21)){
    if(kst.getUTCHours()>=21)kst.setUTCDate(kst.getUTCDate()+1)
    kst.setUTCHours(8,0,0,0)
  }
  return kst.toISOString().slice(0,16).replace('T',' ')
}

export function guardianContacts(row:{mother_phone:string|null;father_phone:string|null},links:{relation:string;roster_phone:string;kakao_phone:string|null}[]){
  const seen=new Set<string>()
  return (['mother','father'] as const).flatMap(role=>{
    const phone=koreanKakaoMobile(row[role==='mother'?'mother_phone':'father_phone'])
    if(!phone||seen.has(phone))return []
    seen.add(phone)
    const link=links.find(l=>l.relation!=='student'&&l.roster_phone===phone)
    return [{role,label:role==='mother'?'어머니':'아버지',phone:maskPhone(phone),linked:!!link,verified:maskPhone(link?.kakao_phone??null)}]
  })
}

export function activeClassIds(classes:{id:string}[],rows:{student_id:string;class_id:string}[],studentId:string){
  const ids=new Set(rows.filter(r=>r.student_id===studentId).map(r=>r.class_id))
  return classes.filter(c=>ids.has(c.id)).map(c=>c.id)
}

export type InviteRole='student'|'mother'|'father'
export type InviteContact={id:string;role:InviteRole;phone:string;label:string;name:string}
export function inviteContacts(rows:Member[],audience:'student'|'parent'):InviteContact[]{
  const contacts:InviteContact[]=[]
  for(const s of rows){
    if(!s.classIds.length)continue
    if(audience==='student'&&s.status==='미가입'){
      contacts.push({id:s.id,name:s.name,role:'student',label:'학생',phone:s.phone})
    }else if(audience==='parent'){
      for(const g of s.guardians)if(!g.linked)contacts.push({id:s.id,name:s.name,role:g.role,label:g.label,phone:g.phone})
    }
  }
  return contacts
}
export type SignupText={student:string;parent:string}
export const defaultSignup:SignupText={
  student:directPortalEnabled?'[에듀노트] 내 수업 로그인':'[에듀노트] 내 수업 가입 (24시간 이내)',
  parent:'[에듀노트] 학부모 리포트 인증',
}
export function signupMessage(parent:boolean,link:string,sms:SignupText=defaultSignup,name='김민수'){
  const title=sms[parent?'parent':'student'].trim().replaceAll('#{학생명}',()=>name)
  return title+'\n'+link+'\n본인만 사용할 수 있습니다. 인증번호는 다른 사람에게 공유하지 않도록 부탁드립니다.'
}

export const blockedNotice:Record<string,string>={
  paused:'미발송 · 강사 설정으로 중지',
  inactive:'미발송 · 수강 종료 또는 대상 아님',
  no_phone:'미발송 · 번호 확인 필요',
  unregistered:'미발송 · 미가입',
  before_signup:'미발송 · 가입·인증 전 기록',
  phone_changed:'미발송 · 번호 변경 또는 재인증 필요',
}
