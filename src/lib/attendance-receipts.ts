import 'server-only'
import { SolapiMessageService } from 'solapi'
import { createServiceClient } from './supabase/service'
import { solapiDeliveryStatus } from './course-retry-delivery'

type Receipt={mid:string;fallback:boolean;overdue:boolean}

export function receiptState(code:string|undefined,fallback:boolean){
  const status=solapiDeliveryStatus(code)
  // A failed Kakao attempt alone cannot rule out successful replacement SMS.
  return status==='failed'&&fallback?'unknown':status
}

export async function syncAttendanceReceipts(batches=1){
  const {SOLAPI_API_KEY:key,SOLAPI_API_SECRET:secret,VERCEL_ENV:env}=process.env
  if(!key||!secret||env!=='production')return
  const db=createServiceClient()
  const service=new SolapiMessageService(key,secret)
  for(let i=0;i<batches;i++){
    const {data,error}=await db.rpc('claim_attendance_receipts')
    if(error)throw error
    const rows:Receipt[]=data??[]
    if(!rows.length)return
    const {messageList}=await service.getMessages({messageIds:rows.map(r=>r.mid),limit:rows.length})
    const results=rows.flatMap<{mid:string;state:string}>(({mid,fallback,overdue})=>{
      const state=receiptState(messageList[mid]?.statusCode,fallback)
      if(state==='failed'||state==='delivered')return [{mid,state}]
      return overdue?[{mid,state:'unknown' as const}]:[]
    })
    if(results.length){
      const saved=await db.rpc('apply_attendance_receipts',{results})
      if(saved.error)throw saved.error
    }
    if(rows.length<50)return
  }
}

export async function refreshAttendanceReceipts(){
  try{await syncAttendanceReceipts()}
  catch{console.error('출결 알림 전달 결과 조회 지연')}
}
