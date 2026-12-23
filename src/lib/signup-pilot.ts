import {createHash} from 'node:crypto'
import type {InviteRole} from './notice-center'
import type {Review} from './talk-review'

export const pilotRoles=['student','mother','father'] as const
export type Pilot={enabled:boolean;student:string;group:string;channel:string;phones:Record<InviteRole,string>;templates:Record<'invite'|'guardian',string>}
export function validSelection(roles:InviteRole[]){
  return Array.isArray(roles)&&roles.length>0&&roles.length<=3&&new Set(roles).size===roles.length&&roles.every(r=>pilotRoles.includes(r))
}
export function pilotPhoneMatches(p:Pilot,role:InviteRole,phone:string){
  return /^010\d{8}$/.test(phone)&&createHash('sha256').update([p.student,role,phone].join(':')).digest('hex')===p.phones[role]
}
export function approvedSignup(p:Pilot,role:InviteRole,review:Review|undefined){
  const key=role==='student'?'invite':'guardian'
  const v=review?.latest
  const origin=role==='student'?'https://student.chujihye.com':'https://parent.chujihye.com'
  if(!v||v.status!=='APPROVED'||!v.id||v.id!==p.templates[key]||review?.approved?.id!==v.id||
    v.channel!==p.channel||v.origin!==origin||v.copy.url!==origin+'/login'||v.copy.format!=='plain'||
    !v.copy.content.trim()||v.copy.content.includes('#{'))return null
  return v.id
}
export type PilotResult='accepted'|'delivered'|'failed'|'unknown'|'duplicate'
export async function deliverOnce(claim:()=>Promise<boolean>,post:()=>Promise<Response>,
  classify:(code?:string)=>Exclude<PilotResult,'duplicate'>,finish:(status:PilotResult,messageId:string)=>Promise<void>):Promise<PilotResult>{
  if(!await claim())return 'duplicate'
  let status:PilotResult='unknown',id=''
  try{
    const res=await post()
    if(res.ok){
      const body=await res.json()
      if(typeof body.messageId==='string'&&body.messageId){
        id=body.messageId
        status=classify(body.statusCode)
      }
    }else if(res.status>=400&&res.status<500&&res.status!==408)status='failed'
  }catch{ /* A timeout may already have reached the provider. Never replay. */ }
  await finish(status,id)
  return status
}
