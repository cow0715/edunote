import 'server-only'
import {createHash} from 'node:crypto'
import {SolapiMessageService} from 'solapi'
import {koreanKakaoMobile} from './course-kakao-phone'
import {solapiDeliveryStatus} from './course-retry-delivery'
import type {Held} from './notice-center'

type Signup = {student_id:string;event_key:string;detail:string}
type Person = {id:string;phone:string|null;mother_phone:string|null;father_phone:string|null}
type Accounts = {
  members:{student_id:string;kakao_id:unknown}[]
  contacts:{student_id:string;relation:string;roster_phone:string|null;kakao_id:unknown}[]
}

export function signupAccount(row:Signup, person?:Person, accounts?:Accounts):NonNullable<Held['account']> {
  if(!person || person.id!==row.student_id || !accounts)return '가입 확인 필요'
  const [,role,key]=row.event_key.split(':')
  if(role!=='student' && role!=='mother' && role!=='father')return '가입 확인 필요'
  const phone=koreanKakaoMobile(role==='student'?person.phone:role==='mother'?person.mother_phone:person.father_phone)
  if(key && !(role==='student' && key==='qr-complete')){
    if(!phone || createHash('sha256').update(person.id+':'+phone).digest('hex').slice(0,16)!==key)return '번호 변경 · 확인 필요'
  }
  if(role!=='student' && !phone)return '가입 확인 필요'
  const linked=role==='student'
    ? accounts.members.some(m=>m.student_id===person.id && !!m.kakao_id)
    : accounts.contacts.some(c=>c.student_id===person.id && c.relation!=='student' &&
        !!c.kakao_id && koreanKakaoMobile(c.roster_phone)===phone)
  return linked?'가입 완료':'미가입'
}

const reasons:Record<string,string>={
  '3101':'발신 프로필 키 확인 필요',
  '3107':'카카오톡 미사용 또는 알림톡 차단',
  '3108':'발송 가능 시간 외 요청',
}
type Result = {status:string;reason?:string;deliveredAt?:string}
type Receipt = {statusCode?:string;dateUpdated?:string}

// Read only. Never alter the dispatch claim, even for a failed receipt.
export async function signupReceipts(rows:Signup[],teacher:string,lookupDeliveryTime=false){
  const results=new Map<Signup,Result>()
  const lookup=new Map<string,Signup[]>()
  for(const row of rows){
    const [status,body]=row.detail.split('|')
    const mid=body?.split(' · ')[2]?.trim()
    if(status==='delivered'&&(!lookupDeliveryTime||!mid)||status==='failed'){
      results.set(row,{status,...(status==='failed'?{reason:'접수 실패 · 솔라피 내역 확인'}:{})})
      continue
    }
    results.set(row,status==='delivered'?{status}:{status:'unknown',reason:mid?'전달 결과 조회 불가':'메시지 ID 없음 · 솔라피 내역 확인'})
    if(mid && /^[\w-]{1,100}$/.test(mid))lookup.set(mid,[...(lookup.get(mid)??[]),row])
  }
  const {SOLAPI_API_KEY:key,SOLAPI_API_SECRET:secret,VERCEL_ENV,COURSE_REVIEW_TEACHER_ID}=process.env
  if(!lookup.size || !key || !secret || VERCEL_ENV!=='production' || !teacher || teacher!==COURSE_REVIEW_TEACHER_ID)return results
  const ids=[...lookup.keys()]
  const batches=Array.from({length:Math.ceil(ids.length/50)},(_,i)=>ids.slice(i*50,i*50+50))
  await Promise.all(batches.map(async messageIds=>{
    let timer:ReturnType<typeof setTimeout>|undefined
    try{
      const service=new SolapiMessageService(key,secret)
      const {messageList}=await Promise.race([
        service.getMessages({messageIds,limit:messageIds.length}),
        new Promise<never>((_,reject)=>{timer=setTimeout(()=>reject(Error('timeout')),4500)}),
      ])
      for(const id of messageIds){
        const message:Receipt|undefined=messageList[id]
        const code=message?.statusCode
        const status=solapiDeliveryStatus(code)
        if(!code || status==='unknown')continue
        for(const row of lookup.get(id)??[]){
          results.set(row,status==='failed'?{status,reason:(reasons[code]??'솔라피 내역 확인')+' ('+code+')'}:status==='delivered'&&message?.dateUpdated?{status,deliveredAt:message.dateUpdated}:{status})
        }
      }
    }catch{
      // A missing receipt or unavailable provider is not evidence of a failed delivery.
    }finally{clearTimeout(timer)}
  }))
  return results
}

export type SignupHistory = Record<string, {label:string; blocked:boolean; requestedAt:string;remind?:boolean;availableAt?:string}>

export function currentSignupKey(row:Signup, person:Omit<Person,'id'>) {
  const [,role,suffix]=row.event_key.split(':')
  if(role!=='student' && role!=='mother' && role!=='father')return
  const phone=koreanKakaoMobile(role==='student'?person.phone:role==='mother'?person.mother_phone:person.father_phone)
  if(!phone)return
  const prefix='signup-v1:'+role
  const digest=createHash('sha256').update(row.student_id+':'+phone).digest('hex').slice(0,16)
  // QR completion has a separate claim and is not a manual invitation.
  if(row.event_key!==prefix && row.event_key!==prefix+':'+digest)return
  return {key:row.student_id+':'+role, retryable:!!suffix && row.detail.startsWith('failed|')}
}

export function signupRecord(requestedAt:string,status:string|undefined,retryable:boolean) {
  const label=status==='delivered'?'수신 완료':status==='accepted'?'결과 대기':
    status==='failed'?'발송 실패':'결과 확인 필요'
  return {requestedAt,label,blocked:!retryable}
}
