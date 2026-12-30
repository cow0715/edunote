import {createRemoteJWKSet,jwtVerify} from 'jose'
import {checkTalkConnection,syncTalkReviews} from '@/lib/talk-sync'

export const maxDuration=60

const issuer='https://token.actions.githubusercontent.com'
const keys=createRemoteJWKSet(new URL(issuer+'/.well-known/jwks'))
const repository='cow0715/edunote'
const ref='refs/heads/main'

async function authorized(request:Request,verify:boolean){
  const header=request.headers.get('authorization')
  if(!header?.startsWith('Bearer '))return false
  try{
    const {payload}=await jwtVerify(header.slice(7),keys,{
      issuer,audience:'edunote-talk-reviews',algorithms:['RS256'],maxTokenAge:'5m',requiredClaims:['exp'],
    })
    return payload.repository===repository&&payload.ref===ref&&
      payload.workflow_ref===repository+'/.github/workflows/talk-reviews.yml@'+ref&&
      (payload.event_name==='schedule'||payload.event_name==='workflow_dispatch'||(verify&&payload.event_name==='push'))
  }catch{return false}
}

export async function POST(request:Request){
  if(process.env.VERCEL_ENV!=='production')return new Response(null,{status:404})
  const verify=new URL(request.url).searchParams.get('verify')==='1'
  if(!await authorized(request,verify))return new Response(null,{status:401})
  try{
    if(verify){
      const status=await checkTalkConnection()
      return Response.json({status},{status:status==='ready'?200:503})
    }
    await syncTalkReviews()
    return new Response(null,{status:204})
  }catch{return new Response(null,{status:503})}
}
