import {blockedNotice} from '@/lib/notice-center'
import type { Attendance } from '@/lib/types'

export type Arrival=Pick<Attendance,'manual_arrival'|'scanned_at'|'qr_partial'|'qr_notice'|'qr_review'>
const states:Record<string,string>={
  ...blockedNotice,
  pending:'알림 대기',sending:'발송 중',accepted:'발송 접수',delivered:'전달 완료',unknown:'발송 확인 필요',
  disabled:'발송 설정 전',failed:'발송 실패',no_phone:'수신 번호 없음',skipped:'발송 취소'
}

export function QrArrival({row}:{row?:Arrival}){
  if(!row?.scanned_at)return null
  const time=new Date(row.scanned_at).toLocaleTimeString('ko-KR',{timeZone:'Asia/Seoul',hour:'2-digit',minute:'2-digit',hour12:false})
  const warning=row.qr_review||['unknown','failed','no_phone'].includes(row.qr_notice??'')
  return <span className="block text-xs leading-5 tabular-nums text-muted-foreground">
    <span className="whitespace-nowrap">{row.manual_arrival?'수동':'QR'} {time}</span>{' · '}
    <span className={warning?'font-semibold text-destructive':''}>{row.qr_review?'결석 확인 필요':row.qr_partial?'일부 전달 실패':states[row.qr_notice??'']??'미발송'}</span>
  </span>
}

export function noticeKind(row?:Arrival){
  if(!row?.scanned_at)return
  if(row.qr_review)return '등원'
  if(['accepted','delivered','unknown','failed','skipped'].includes(row.qr_notice??''))return '출결 정정'
}
