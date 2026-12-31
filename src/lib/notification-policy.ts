import type {Channel} from './notice-dashboard'

export type AutoRule={
  paused:boolean
  audience:'student'|'both'|'mother'|'father'
  hour:number
  weekday:number
  days:number
  delay:number
  stage:'all'|'initial'|'repeat'
}
export type Rules=Partial<Record<Channel,AutoRule>>
export const guardianChannel=(key:Channel)=>['attendance','correction','guardian','weekly','absent','again'].includes(key)
export const delayable=(key:Channel)=>['absent','material','makeup','again','guardian'].includes(key)
export const optInChannel=(key:Channel)=>['weekly','overdue','absent','material','makeup','again'].includes(key)
export const weekdays=['월','화','수','목','금','토','일']
export function policy(key:Channel,value?:Partial<AutoRule>|null):AutoRule{
  return {
    paused:optInChannel(key)&&!value?.audience?true:value?.paused===true,
    audience:!guardianChannel(key)?'student':value?.audience==='mother'||value?.audience==='father'?value.audience:'both',
    hour:timed(key)&&value&&validHour(value.hour??0)?value.hour!:18,
    weekday:key==='weekly'&&value&&Number.isInteger(value.weekday)&&value.weekday!>=1&&value.weekday!<=7?value.weekday!:7,
    days:key==='overdue'&&value?.days===2?2:1,
    delay:delayable(key)&&(value?.delay===30||value?.delay===60)?value.delay:0,
    stage:key==='homework'&&(value?.stage==='initial'||value?.stage==='repeat')?value.stage:'all',
  }
}
export function permits(rule:AutoRule,role:string,stage?:number){
  return !rule.paused&&(rule.audience===role||rule.audience==='both'&&(role==='mother'||role==='father'))&&
    (rule.stage==='all'||stage===(rule.stage==='initial'?0:1))
}
export const audienceName={student:'학생',both:'보호자 모두',mother:'어머니',father:'아버지'}
export function timing(key:Channel,r:AutoRule){
  if(key==='weekly')return '매주 '+weekdays[r.weekday-1]+'요일 '+r.hour+'시'
  if(key==='overdue')return (r.days===1?'마감 전날':'마감 2일 전')+' '+r.hour+'시'
  if(key==='homework')return ({all:'모든 확인 단계',initial:'최초 확인만',repeat:'재확인만'})[r.stage]+' · 즉시'
  const event={guardian:'학생 가입',absent:'자동 결석 확정',material:'자료 등록',makeup:'영상 안내 요청',again:'최종 미완료 확정',
    answer:'첫 답변 등록',attendance:'QR 등원 또는 수동 요청',correction:'출결 정정 확정',vocab:'재시험 확정',invite:'직접 요청 또는 QR 등록'}[key]
  return event+(r.delay?' '+r.delay+'분 후':key==='material'?' · 1분 단위 묶음':' 즉시')
}
export const timed=(key:string)=>key==='weekly'||key==='overdue'
export const validHour=(hour:number)=>Number.isInteger(hour)&&hour>=9&&hour<=20
export function canRemind(status:string,at:string|undefined,now:number){
  return status==='delivered'&&!!at&&Number.isFinite(Date.parse(at))&&now-Date.parse(at)>=86400000
}
export function runnerHealth(row:{finished_at:string;outcome:string;claimed:number}|null,now:number){
  if(!row||row.outcome!=='ok'||!(now-Date.parse(row.finished_at)<180000))return '실행 확인 필요'
  return row.claimed?'최근 처리 대상 '+row.claimed+'건':'정상 실행 · 대상 없음'
}
