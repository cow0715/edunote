import {observeSchedule} from '@/lib/schedule-health'
import {createRemoteJWKSet,jwtVerify} from 'jose'
import {checkTalkConnection,submitInitialReviews,syncTalkReviews} from '@/lib/talk-sync'

export const maxDuration=60

const issuer='https://token.actions.githubusercontent.com'
const keys=createRemoteJWKSet(new URL(issuer+'/.well-known/jwks'))
const repository='cow0715/edunote'
const ref='refs/heads/main'

async function authorized(request:Request,verify:boolean,discover:boolean){
  const header=request.headers.get('authorization')
  if(!header?.startsWith('Bearer '))return false
  try{
    const {payload}=await jwtVerify(header.slice(7),keys,{
      issuer,audience:'edunote-talk-reviews',algorithms:['RS256'],maxTokenAge:'5m',requiredClaims:['exp'],
    })
    if(discover&&payload.event_name!=='workflow_dispatch')return false
    const valid=payload.repository===repository&&payload.ref===ref&&
      payload.workflow_ref===repository+'/.github/workflows/talk-reviews.yml@'+ref&&
      (payload.event_name==='schedule'||payload.event_name==='workflow_dispatch'||(verify&&payload.event_name==='push'))
    return valid ? payload.event_name : false
  }catch{return false}
}

export async function POST(request:Request){
  if(process.env.VERCEL_ENV!=='production')return new Response(null,{status:404})
  const verify=new URL(request.url).searchParams.get('verify')==='1'
  const discover=new URL(request.url).searchParams.get('import')==='1'
  const group=new URL(request.url).searchParams.get('submit')
  const submit=group==='attendance-v1'||group==='answer-v1'
  const event=await authorized(request,verify,discover||submit)
  if(!event)return new Response(null,{status:401})
  const scheduled=event==='schedule'&&!verify&&!discover&&!submit
  try{
    if(verify){
      const status=await checkTalkConnection()
      return Response.json({status},{status:status==='ready'?200:503})
    }
    if(submit)return Response.json({report:await submitInitialReviews(group==='answer-v1')})
    const report=await syncTalkReviews(discover)
    if(discover)return report?Response.json({report}):new Response(null,{status:503})
    if(scheduled)await observeSchedule('talk-reviews',report?'ok':'skipped')
    return new Response(null,{status:204})
  }catch{
    if(scheduled)await observeSchedule('talk-reviews','failed')
    return new Response(null,{status:503})
  }
}
