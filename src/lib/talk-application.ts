import {isOperational,studentOrigin} from './operational-talk'
import type {Channel} from './notice-dashboard'
import type {Review,Version} from './talk-review'

export const additional=['material','makeup','again','absent','weekly','overdue'] as const
export type CourseMessage=typeof additional[number]|'invite'|'guardian'|'homework'|'vocab'
export function isCourseMessage(key:string):key is CourseMessage{
  return additional.some(k=>k===key)||key==='invite'||key==='guardian'||key==='homework'||key==='vocab'
}

// Missing live means the row predates explicit application. null means no version was applied.
export function liveVersion(key:Channel|'mock',review?:Review){
  if(!review)return
  if(isOperational(key)||Object.hasOwn(review,'live'))return review.live??undefined
  const v=review.latest
  if(!v.id||v.status!=='APPROVED'||review.approved?.id!==v.id)return
  if(key!=='invite'&&key!=='guardian'&&v.n<2)return
  return v
}

export function compatibleVersion(key:CourseMessage|'mock',v:Version,channel?:string){
  const origin=['guardian','weekly','absent','again'].includes(key)?'https://parent.chujihye.com':studentOrigin
  if(!channel||v.channel!==channel||v.origin!==origin||!v.id||v.status!=='APPROVED')return false
  return key==='invite'||key==='guardian'
    ? v.copy.url===origin+'/login'&&v.copy.format==='plain'&&!v.copy.content.includes('#{')
    : v.copy.url==='#{이동경로}'
}

export function deliveryVersion(key:CourseMessage|'mock',review:Review|undefined,channel?:string){
  const v=liveVersion(key,review)
  return v&&compatibleVersion(key,v,channel)?v:undefined
}

export function awaitingApplication(key:Channel,review?:Review){
  const v=review?.latest
  if(review&&isCourseMessage(key)&&!Object.hasOwn(review,'live'))return false
  return !!v?.id&&review?.handledId!==v.id&&v.status==='APPROVED'&&review?.approved?.id===v.id&&liveVersion(key,review)?.id!==v.id
}

export function needsReviewSync(key:Channel,review:Review){
  return !!review.latest.id&&(['PENDING','INSPECTING'].includes(review.latest.status)||awaitingApplication(key,review))
}

// Restoring changes the sender, never the inspection being tracked.
export function switchVersion(review:Review,next:Version,automatic:boolean):Review{
  if(!next.id||next.status!=='APPROVED')throw Error('승인된 문구만 적용할 수 있어요.')
  const history=[...(review.live?[review.live]:[]),...(review.history??[])]
    .filter((v,i,all)=>v.id&&v.id!==next.id&&v.status==='APPROVED'&&all.findIndex(x=>x.id===v.id)===i)
    .slice(0,10)
  return {...review,live:next,history,handledId:automatic?next.id:review.handledId}
}
