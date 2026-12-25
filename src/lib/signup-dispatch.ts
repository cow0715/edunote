import type {InviteRole} from './notice-center'
const recipientRoles=['student','mother','father'] as const
export function validSelection(roles:InviteRole[]){
  return Array.isArray(roles)&&roles.length>0&&roles.length<=3&&new Set(roles).size===roles.length&&roles.every(r=>recipientRoles.includes(r))
}
export type DispatchResult='accepted'|'delivered'|'failed'|'unknown'|'duplicate'
export async function deliverOnce(claim:()=>Promise<boolean>,post:()=>Promise<Response>,
  classify:(code?:string)=>Exclude<DispatchResult,'duplicate'>,finish:(status:DispatchResult,messageId:string)=>Promise<void>):Promise<DispatchResult>{
  if(!await claim())return 'duplicate'
  let status:DispatchResult='unknown',id=''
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
