import { events,type Held } from './notice-center'

export const channels={
  invite:['학생 가입 안내','학생 · 직접 발송 및 QR 등록 완료'],
  guardian:['보호자 가입 안내','학생 가입 시 미가입 보호자에게 자동 안내'],
  attendance:['등원 안내','인증한 보호자 · QR 출석 또는 수동 요청'],
  correction:['출결 정정','기존 안내 대상 보호자 · 출결 변경 확정 시'],
  answer:['질문 답변','학생 · 강사가 첫 답변을 등록하면'],
  vocab:['단어 재시험','학생 · 재시험 확정 시'],
  homework:['숙제 미완료','학생 · 최초 확인 및 재확인 시'],
  absent:['결석 안내','학부모 · 수업 종료 30분 후 자동 결석 시'],
  material:['수업 자료','학생 · 강사 등록 시'],
  makeup:['보강 영상','해당 학생 · 강사 등록 시'],
  again:['숙제 최종 미완료','학부모 · 재재확인 후에도 미완료 시'],
  overdue:['단어 재시험 미응시','학생 · 마감 전날 오후 6시'],
  weekly:['주간 리포트','학부모 · 일요일 오후 6시'],
} as const
export type Channel=keyof typeof channels
export type DispatchInfo={paused:boolean;unavailable?:string;configured?:boolean}
export type DispatchMap=Partial<Record<Channel,DispatchInfo>>
export const channelKeys=Object.keys(channels) as Channel[]
export const dispatchKey=(key:Channel)=>'dispatch:'+key

export function noticeTitle(h:Held){
  if(h.kind==='sms')return '문자'
  if(h.kind==='blocked')return h.detail.split(' · ')[0]
  if(h.kind==='arrival')return '등원 안내'
  if(h.kind==='correction')return '출결 정정'
  return events[h.kind][0]
}
export const isHeld=(h:Held)=>['승인 대기','blocked','skipped','no_phone','no_config','superseded','paused'].includes(h.status)
export const needsReview=(h:Held)=>['failed','unknown','no_phone','no_config'].includes(h.status)
export const deliveryFilters: Record<string,(row:Held)=>boolean> = {
  '수신 완료': row=>row.status==='delivered',
  '문자 발송': row=>['sent','scheduled'].includes(row.status),
  '결과 대기': row=>['accepted','sending'].includes(row.status),
  '실패·확인': needsReview,
  '미발송': row=>isHeld(row)&&!needsReview(row),
}
const labels:Record<string,string>={'승인 대기':'보류 · 미발송',no_config:'설정 확인',superseded:'이전 기록',no_phone:'번호 확인',delivered:'수신 완료',accepted:'접수 · 결과 대기',failed:'발송 실패',unknown:'결과 확인 필요',skipped:'대상 제외',sending:'처리 중',sent:'문자 접수 기록',scheduled:'문자 예약 접수',paused:'발송 중지'}
export const deliveryLabel=(h:Held)=>h.status==='blocked'?h.reason??'미발송':labels[h.status]??h.status
export const koreaDate=(time:number)=>new Date(time+9*3600000).toISOString().slice(0,10)
export function groupHistory(rows:Held[]){
  const result:Held[][]=[]
  const recent=new Map<string,Held[]>()
  for(const row of [...rows].sort((a,b)=>Date.parse(b.date)-Date.parse(a.date))){
    // Never combine namesakes or separate notification runs.
    const key=row.studentId&&row.kind==='invite'&&row.account&&/^(어머니|아버지)/.test(row.detail)
      ?[row.studentId,row.classId,koreaDate(Date.parse(row.date))].join(':'):row.group
    const group=key?recent.get(key):undefined
    if(group&&Math.abs(Date.parse(group[0].date)-Date.parse(row.date))<60000&&!group.some(h=>h.detail===row.detail)){
      group.push(row)
    }else{
      const next=[row]
      result.push(next)
      if(key)recent.set(key,next)
    }
  }
  return result
}
