import 'server-only'
import {createHmac,randomBytes} from 'node:crypto'
import {isDeepStrictEqual} from 'node:util'
import {inspectionIssues,templateOrigin} from './talk-inspection'
import {preflight} from './notice-planning'
import {isOperational,operational,messageCopy,messageIssues,remoteMessage,studentOrigin,type OperationalKey} from './operational-talk'
import {compatibleVersion,deliveryVersion,isCourseMessage,awaitingApplication,needsReviewSync,switchVersion,type CourseMessage} from './talk-application'
import {type ReviewKey,registration,reconcile,type Review,type Remote,type Version} from './talk-review'
import {channelKeys,type Channel} from './notice-dashboard'
import {createServiceClient} from './supabase/service'

export function originFor(key:ReviewKey){
  if(isOperational(key))return studentOrigin
  return templateOrigin(key,{
    common:process.env.COURSE_REVIEW_ORIGIN,
    student:process.env.COURSE_REVIEW_STUDENT_ORIGIN,
    parent:process.env.COURSE_REVIEW_PARENT_ORIGIN,
  })
}

function matchesCourseTemplate(key:CourseMessage,v:Version,r:Remote,channel:string,origin:string){
  if(!compatibleVersion(key,v,channel)||r.channelId!==channel||r.isDeleted||r.content!==v.copy.content||
    r.categoryCode!==v.category||r.messageType!=='BA'||!v.copy.button)return false
  if(preflight(key,v.copy,v.category,!!v.image,!!origin).length||inspectionIssues(key,v.copy,origin).length)return false
  const expected=registration(key,v,channel,origin)
  const button=r.buttons?.[0]
  if(r.buttons?.length!==1||button?.buttonType!=='WL'||button.buttonName!==v.copy.button||
    button.linkMo!==expected.buttons[0].linkMo||(button.linkPc!==expected.buttons[0].linkPc&&!((key==='invite'||key==='guardian')&&!button.linkPc))||
    r.emphasizeType!==expected.emphasizeType)return false
  switch(v.copy.format){
    case 'title':return r.emphasizeTitle===v.copy.title&&r.emphasizeSubtitle==='추지혜영어'
    case 'image':return r.imageId===v.image
    case 'list':return 'item' in expected&&r.header===v.copy.title&&isDeepStrictEqual(r.item?.list,expected.item.list)
    case 'plain':return true
  }
}

export function templateApi<T=Remote>(method:string,path:string,body?:unknown):Promise<T>{
  return kakaoApi<T>(method,'templates'+path,body)
}

async function kakaoApi<T>(method:string,path:string,body?:unknown):Promise<T>{
    const date=new Date().toISOString(),salt=randomBytes(16).toString('hex')
    const signature=createHmac('sha256',process.env.SOLAPI_API_SECRET!).update(date+salt).digest('hex')
    const res=await fetch('https://api.solapi.com/kakao/v2/'+path,{method,headers:{'Content-Type':'application/json',
      Authorization:'HMAC-SHA256 apiKey='+process.env.SOLAPI_API_KEY+', date='+date+', salt='+salt+', signature='+signature},
      body:JSON.stringify(body),cache:'no-store',redirect:'error',signal:AbortSignal.timeout(12000)})
    if(!res.ok)throw Error('SOLAPI '+res.status)
    return res.json()
  }

export async function verifyVersion(key:Channel,v:Version,channel:string,remote?:Remote){
  const origin=originFor(key)
  if(!v.id||v.status!=='APPROVED'||v.channel!==channel||!origin||v.origin!==origin)return false
  const r=remote??await templateApi<Remote>('GET','/'+encodeURIComponent(v.id))
  if(r.templateId!==v.id||r.status!=='APPROVED'||r.categoryCode!==v.category)return false
  return isOperational(key)?isDeepStrictEqual(remoteMessage(key,r,channel),v.copy)
    :matchesCourseTemplate(key,v,r,channel,origin)
}

function legacyId(key:OperationalKey){
  if(key==='answer')return
  return key==='attendance'?process.env.SOLAPI_ATTENDANCE_TEMPLATE_ID:
    process.env.SOLAPI_ATTENDANCE_CORRECTION_TEMPLATE_ID
}

async function formerTemplate(key:OperationalKey,channel:string,nextId:string,id=legacyId(key)){
  if(!id||id===nextId)return
  const remote=await templateApi('GET','/'+encodeURIComponent(id))
  const copy=remoteMessage(key,remote,channel)
  if(remote.templateId!==id||remote.status!=='APPROVED'||!copy)return
  return {n:0,id,channel,origin:studentOrigin,copy,status:remote.status,category:remote.categoryCode!,image:''} satisfies Version
}

export async function autoApply(key:Channel,review:Review,channel:string,remote?:Remote):Promise<Review>{
  if(!awaitingApplication(key,review)||process.env.COURSE_ALIMTALK_REVIEW_RELEASE!=='approved')return review
  const next=review.latest
  // Store the review result even if a follow-up GET fails. The next sync retries it.
  try{
    if(!await verifyVersion(key,next,channel,remote))return review
  }catch{return review}
  if(!review.live&&isOperational(key)){
    try{
      const previous=await formerTemplate(key,channel,next.id!)
      if(previous)review={...review,live:previous}
    }catch(error){
      // Retry transient failures rather than dropping a recoverable previous sender.
      if(!(error instanceof Error)||error.message!=='SOLAPI 404')return review
    }
  }
  return switchVersion(review,next,true)
}

async function listForImport(channelId:string){
  const params=new URLSearchParams({channelId,limit:'100'})
  const all:Remote[]=[]
  for(let page=0;page<5;page++){
    const result=await templateApi<{templateList:Remote[];nextKey?:string}>('GET','?'+params)
    all.push(...result.templateList.filter(t=>!t.isDeleted&&t.channelId===channelId))
    if(!result.nextKey)return all
    params.set('startKey',result.nextKey)
  }
  throw Error('전체 목록을 확인하지 못했어요.')
}

// Manual first registration only. Never accept arbitrary copy or a channel from the caller.
export async function submitInitialReviews(answerOnly:boolean){
  const {COURSE_REVIEW_TEACHER_ID:teacher,SOLAPI_KAKAO_PF_ID:channel}=process.env
  if(process.env.VERCEL_ENV!=='production'||!teacher||!channel||!process.env.SOLAPI_API_KEY||
    !process.env.SOLAPI_API_SECRET||process.env.COURSE_ALIMTALK_REVIEW_RELEASE!=='approved')throw Error('configuration')
  const db=createServiceClient()
  const table=()=>db.from('course_notice_settings')
  const [list,categories]=await Promise.all([listForImport(channel),templateApi<{code:string;name:string}[]>('GET','/categories')])
  const category=(categories.find(c=>answerOnly?/질문.*답변/.test(c.name):/출결|등하원|출석/.test(c.name))??categories.find(c=>c.code==='004001'))?.code
  if(!category)throw Error('category')
  const submit=async(key:OperationalKey)=>{
    const match={teacher_id:teacher,scope:'review:'+key}
    const current=await table().select('config,updated_at').match(match).maybeSingle()
    if(current.error)throw current.error
    const copy=messageCopy(key)
    const existing:Review|undefined=current.data?.config
    if(existing&&(existing.latest.n!==1||existing.latest.channel!==channel||
      !isDeepStrictEqual(existing.latest.copy,copy)||existing.live))return 'existing'
    if(existing&&['REJECTED','APPROVED','INSPECTING'].includes(existing.latest.status))return existing.latest.status
    const matches=list.filter(t=>t.content===copy.content)
    if(matches.length>1)return 'duplicate'
    const found=matches[0]
    if(found&&!isDeepStrictEqual(remoteMessage(key,found,channel),copy))return 'incompatible'
    if(existing&&!existing.latest.id&&!found)return 'registration-unknown'
    let state:Review=existing??{latest:{n:1,channel,origin:studentOrigin,category:found?.categoryCode??category,
      image:'',copy,status:'creating'}}
    if(messageIssues(key,copy,state.latest.category).length)return 'invalid'
    let stamp=current.data?.updated_at
    async function save(next:Review){
      const updated_at=new Date(Math.max(Date.now(),stamp?Date.parse(stamp)+1:0)).toISOString()
      const write=stamp?table().update({config:next,updated_at}).match(match).eq('updated_at',stamp)
        :table().insert({...match,config:next,updated_at})
      const saved=await write.select('updated_at').single()
      if(saved.error)throw saved.error
      stamp=saved.data.updated_at
      state=next
    }
    if(!existing)await save(state)
    if(!state.latest.id&&!found){
      const created=await templateApi('POST','',registration(key,state.latest,channel,studentOrigin))
      await save(reconcile(state,created,channel))
    }
    const id=state.latest.id??found?.templateId
    if(!id)return 'registration-unknown'
    const path='/'+encodeURIComponent(id)
    async function refresh(){
      const remote=await templateApi('GET',path)
      if(remote.templateId!==id||remote.categoryCode!==state.latest.category||
        !isDeepStrictEqual(remoteMessage(key,remote,channel!),copy))throw Error('mismatch')
      await save(await autoApply(key,reconcile(state,remote,channel!),channel!,remote))
    }
    await refresh()
    if(state.latest.status==='PENDING'){
      await templateApi('PUT',path+'/inspection',{comment:operational[key].reason})
      await refresh()
    }
    return state.latest.status
  }
  const report:Partial<Record<OperationalKey,string>>={}
  for(const key of answerOnly?['answer'] as const:['attendance','correction'] as const){
    try{report[key]=await submit(key)}
    catch(error){report[key]=error instanceof Error&&/^SOLAPI [0-9]{3}$/.test(error.message)?error.message:'failed'}
  }
  return report
}

export async function syncTalkReviews(discover=false){
  const {COURSE_REVIEW_TEACHER_ID:teacher,SOLAPI_KAKAO_PF_ID:channel,SOLAPI_API_KEY:key,SOLAPI_API_SECRET:secret}=process.env
  if(process.env.VERCEL_ENV!=='production'||!teacher||!channel||!key||!secret||process.env.COURSE_ALIMTALK_REVIEW_RELEASE!=='approved')return
  const db=createServiceClient()
  const table=()=>db.from('course_notice_settings')
  const rows=await table().select('scope,config,updated_at').eq('teacher_id',teacher).in('scope',channelKeys.map(k=>'review:'+k))
  if(rows.error)throw rows.error
  // Import only untouched scopes. A concurrent editor always wins on the composite primary key.
  const existing=new Set(rows.data.map(row=>row.scope))
  const missing=channelKeys.filter(isOperational).filter(key=>key!=='answer'&&!existing.has('review:'+key))
  const report:Partial<Record<OperationalKey,string>>={}
  const list=discover&&missing.some(key=>!legacyId(key))?await listForImport(channel):[]
  const imports=missing.map(async key=>{
    let id=legacyId(key)
    if(!id){
      if(!discover)return
      const related=list.filter(t=>operational[key].fields.every(f=>t.content?.includes('#{'+f+'}')))
      const approved=related.filter(t=>t.status==='APPROVED')
      const candidates=approved.filter(t=>t.templateId&&remoteMessage(key,t,channel))
      if(candidates.length!==1){
        report[key]=candidates.length?'ambiguous':approved.length?'incompatible':related.length?'unapproved':'no-match'
        return
      }
      id=candidates[0].templateId
    }
    const previous=await formerTemplate(key,channel,'',id)
    if(!previous)throw Error('기존 발송본 검증 실패')
    const version={...previous,n:1}
    const config=switchVersion({latest:version,approved:version},version,true)
    const saved=await table().upsert({teacher_id:teacher,scope:'review:'+key,config},
      {onConflict:'teacher_id,scope',ignoreDuplicates:true})
    if(saved.error)throw saved.error
    report[key]='processed'
  })
  const updates=rows.data.map(async row=>{
    const id=channelKeys.find(k=>row.scope==='review:'+k)
    const current:Review=row.config
    if(!id||!needsReviewSync(id,current))return
    const remote=await templateApi('GET','/'+encodeURIComponent(current.latest.id!))
    // Capture the pre-transition sender before reconciling a formerly pending legacy row.
    const base=isCourseMessage(id)&&!Object.hasOwn(current,'live')
      ?{...current,live:deliveryVersion(id,current,channel)??null}:current
    const next=await autoApply(id,reconcile(base,remote,channel),channel,remote)
    if(!isDeepStrictEqual(current,next)){
      const updated_at=new Date(Math.max(Date.now(),Date.parse(row.updated_at)+1)).toISOString()
      const saved=await table().update({config:next,updated_at}).match({teacher_id:teacher,scope:row.scope,updated_at:row.updated_at})
      if(saved.error)throw saved.error
    }
    if(awaitingApplication(id,next))throw Error('승인본 검증 실패')
  })
  const results=await Promise.allSettled([...imports,...updates])
  if(results.some(r=>r.status==='rejected'))throw Error('일부 알림톡 검수 조회 실패')
  return report
}

// Authenticated deployment check. Never return channel IDs, template text or credentials.
export async function checkTalkConnection(){
  const {COURSE_REVIEW_TEACHER_ID:teacher,SOLAPI_KAKAO_PF_ID:channel,SOLAPI_API_KEY:key,SOLAPI_API_SECRET:secret}=process.env
  if(!teacher||!channel||!key||!secret)return 'configuration'
  const results=await Promise.allSettled([
    createServiceClient().from('course_notice_settings').select('scope').eq('teacher_id',teacher).in('scope',channelKeys.map(k=>'review:'+k)),
    kakaoApi<{channelId:string}>('GET','channels/'+encodeURIComponent(channel)),
    templateApi<{templateList:Remote[]}>('GET','?'+new URLSearchParams({channelId:channel,limit:'1'})),
  ] as const)
  const [settings,profile,templates]=results
  if(settings.status==='rejected'||settings.value.error)return 'settings'
  if(profile.status==='rejected'||profile.value.channelId!==channel)return 'channel'
  if(templates.status==='rejected'||!Array.isArray(templates.value.templateList)||
    templates.value.templateList.some(t=>t.channelId!==channel))return 'templates'
  if(process.env.COURSE_ALIMTALK_REVIEW_RELEASE!=='approved')return 'review-locked'
  if(originFor('invite')!==studentOrigin||originFor('guardian')!=='https://parent.chujihye.com')return 'origins'
  return 'ready'
}
