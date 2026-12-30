import 'server-only'
import { scheduleAttendance } from './attendance-delivery'

export type ScanResult = {
  message:string
  login?:string
  time?:string
  retry?:boolean
  choices?:{id:string;label:string;time:string}[]
}

type Arrival = {
  status:string
  kind?:string
  id?:string
  time?:string
  choices?:ScanResult['choices']
}

// Called once per scan RPC. Rendering a saved result must never dispatch again.
export function processArrival(data:Arrival):ScanResult {
  if(data.status==='choose')return {message:'출석할 수업을 선택해야 출석이 완료돼요.',choices:data.choices}
  if(data.status==='changed')return {message:'신청 내역이나 출석 시간이 바뀌었어요. 다시 스캔해 주세요.'}
  if(data.kind==='clinic'){
    if(data.status==='review')return {message:'클리닉 결석 기록이 있어요. 선생님께 확인을 요청해 주세요.'}
    return {time:String(data.time),message:data.status==='duplicate'?'이미 클리닉에 출석했어요':'클리닉 출석을 완료했어요'}
  }
  if(data.status==='present'||data.status==='late'){
    if(data.id)scheduleAttendance([{id:data.id,revision:0}])
    return {time:String(data.time),message:data.status==='late'?'지각으로 기록했어요':'출석을 완료했어요'}
  }
  switch(data.status){
    case 'duplicate': return {time:String(data.time),message:'이미 출석했어요'}
    case 'review': return {message:'결석 기록이 있어요. 선생님께 출석 확인을 요청해 주세요.'}
    case 'holiday': return {message:'오늘은 이 반의 정규수업이나 신청한 클리닉이 없어요.'}
    case 'outside': return {message:'지금은 출석 가능한 시간이 아니에요.'}
    case 'other': return {message:'이 반의 수강생이 아니에요.'}
    default: return {message:'사용할 수 없는 QR이에요. 선생님께 문의해 주세요.'}
  }
}
