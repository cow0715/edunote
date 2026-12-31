'use server'
import {createHmac,randomBytes} from 'node:crypto'
import sharp from 'sharp'
import {readFile} from 'node:fs/promises'
import {join} from 'node:path'
import {revalidatePath} from 'next/cache'
import {isDeepStrictEqual} from 'node:util'
import {originFor,templateApi,autoApply,verifyVersion} from '@/lib/talk-sync'
import {noticeOwner} from './notice-data'
import {defaults,validConfig,validSignupButton,type Config} from '@/lib/notice-center'
import {presets,weeklyBanner,type TalkKey} from '@/lib/talk-presets'
import {inspectionComment,inspectionIssues} from '@/lib/talk-inspection'
import {preflight} from '@/lib/notice-planning'
import {isOperational,operational,messageCopy,messageIssues,remoteMessage,type MessageDraft,type OperationalKey} from '@/lib/operational-talk'
import {deliveryVersion,isCourseMessage,awaitingApplication,switchVersion} from '@/lib/talk-application'
import {type ReviewKey,copyFor,registration,reconcile,type Review,type Remote} from '@/lib/talk-review'

export async function reviewTalk(key:ReviewKey,action:'submit'|'refresh'|'retry'|'import'|'restore',n:number,shown:ReturnType<typeof copyFor>,category:string,image:string,templateId?:string){
  const {teacher,db}=await noticeOwner()
  const {SOLAPI_API_KEY:apiKey,SOLAPI_API_SECRET:secret,SOLAPI_KAKAO_PF_ID:channel}=process.env
  const origin=originFor(key)
  if(((action==='submit'||action==='retry'||action==='restore')&&process.env.COURSE_ALIMTALK_REVIEW_RELEASE!=='approved')||teacher!==process.env.COURSE_REVIEW_TEACHER_ID||
    !apiKey||!secret||!channel||(!Object.hasOwn(presets,key)&&!isOperational(key))||!['submit','refresh','retry','import','restore'].includes(action))return '검수 연동이 잠겨 있습니다.'
  const connectedChannel=channel
  const match={teacher_id:teacher,scope:'review:'+key}
  const row=await db.from('course_notice_settings').select('config,updated_at').match(match).maybeSingle()
  if(row.error)throw row.error
  let stamp=row.data?.updated_at
  let state:Review|undefined=row.data?.config
  // Snapshot the previous sender before any transition, including polling an older pending row.
  const previous=isCourseMessage(key)?deliveryVersion(key,state,channel):undefined
  const stale='다른 작업이 반영됐어요. 새로고침해 주세요.'
  if((state?.latest.n??0)!==n)return stale
  async function save(config:Review,remote?:Remote){
    if(isCourseMessage(key)&&!Object.hasOwn(config,'live'))config={...config,live:previous??null}
    if(action!=='restore'&&(isCourseMessage(key)||isOperational(key)))config=await autoApply(key,config,connectedChannel,remote)
    const updated_at=new Date(Math.max(Date.now(),stamp?Date.parse(stamp)+1:0)).toISOString()
    const table=db.from('course_notice_settings')
    const query=stamp?table.update({config,updated_at}).match(match).eq('updated_at',stamp):table.insert({...match,config,updated_at})
    const res=await query.select('updated_at').single()
    if(res.error)throw res.error
    stamp=res.data.updated_at
    revalidatePath('/notifications')
  }
  if(action==='restore'){
    const v=state?.history?.find(item=>item.id===templateId)
    if((!isOperational(key)&&!isCourseMessage(key))||!state||!v?.id||state.live?.id===v.id||
      awaitingApplication(key,state)||!isDeepStrictEqual(shown,v.copy))return stale
    try{
      if(!await verifyVersion(key,v,channel))return '현재 채널에서 사용할 수 없는 승인본이에요. 기존 문구를 유지했어요.'
      await save(switchVersion(state,v,false))
      return ''
    }catch{return '승인 상태를 확인하지 못했어요. 다시 시도해 주세요.'}
  }
  if(action==='import'){
    if((state&&state.latest.status!=='creating')||!origin||(!isOperational(key)&&key!=='invite'&&key!=='guardian')||!templateId||!/^[\w-]{1,100}$/.test(templateId))return '템플릿 코드와 기존 검수 이력을 확인하세요.'
    try{
      const remote=await templateApi('GET','/'+encodeURIComponent(templateId))
      if(!remote||remote.templateId!==templateId||remote.channelId!==channel||remote.isDeleted)return '이 채널에서 해당 템플릿을 찾지 못했어요.'
      const copy=importCopy(key,remote,channel,origin)
      if(!copy||!isDeepStrictEqual(copy,shown)||state&&(!isDeepStrictEqual(state.latest.copy,copy)||state.latest.category!==remote.categoryCode))return '이 알림의 변수와 버튼에 맞는 템플릿을 선택하세요.'
      const next=reconcile({...state,latest:{n:state?.latest.n??1,id:remote.templateId,copy,category:remote.categoryCode!,image:'',origin,channel,status:'creating'}},remote,channel)
      await save(next,remote)
      return ''
    }catch{return 'SOLAPI 템플릿을 연결하지 못했어요. 코드와 API 권한을 확인하세요.'}
  }
  if(action==='submit'){
    const ready=await reviewOptions(key)
    if(!ready.categories.some(item=>item.code===category)||image!==(shown.format==='image'?ready.asset?.id||'':''))return '목록에서 카테고리를 선택하고 이미지 등록 상태를 확인하세요.'
    if(state&&!['APPROVED','REJECTED'].includes(state.latest.status))return stale
    const base=await db.from('course_notice_settings').select('config').match({...match,scope:isOperational(key)?'draft:'+key:'all'}).maybeSingle()
    if(base.error)throw base.error
    const draft=base.data?.config
    const copy=isOperational(key)?messageCopy(key,draft?.content):copyFor(draft??defaults(),key)
    const problems=isOperational(key)?messageIssues(key,copy,category):preflight(key,copy,category,!!ready.asset?.id,!!origin)
    if(!isOperational(key))problems.push(...inspectionIssues(key,copy,origin))
    if(problems.length)return problems.join(' ')
    if(!isDeepStrictEqual(copy,shown))return '먼저 최신 문구를 저장해 주세요.'
    if(state?.latest.status==='APPROVED'&&isDeepStrictEqual(copy,state.latest.copy)&&category===state.latest.category&&image===state.latest.image&&state.latest.origin===origin&&state.latest.channel===channel)return '이미 승인된 버전입니다.'
    state={...state,latest:{n:n+1,copy,status:'creating',category,image,origin,channel}}
    let payload
    try{payload=registration(key,state.latest,channel,origin)}catch{return '카테고리, 강조 형식, 이미지 ID와 HTTPS 연결 주소를 확인해 주세요.'}
    await save(state)
    try{
      state=reconcile(state,await templateApi('POST','',payload),channel)
      await save(state)
    }catch{return '등록 결과를 확인하지 못해 중복 요청을 막았어요. 기존 검수본을 확인해 주세요.'}
    if(state.latest.status!=='PENDING')return ''
  }
  const retryApproval=action==='refresh'&&(isCourseMessage(key)||isOperational(key))&&awaitingApplication(key,state)
  if(!state?.latest.id||(!retryApproval&&!['INSPECTING','PENDING'].includes(state.latest.status)))return stale
  if(action==='retry'){
    if(state.latest.channel!==channel||state.latest.origin!==origin)return '등록 당시의 채널과 연결 주소를 SOLAPI에서 확인하세요.'
    const issues=isOperational(key)?messageIssues(key,state.latest.copy,state.latest.category):[...preflight(key,state.latest.copy,state.latest.category,!!state.latest.image,!!origin),...inspectionIssues(key,state.latest.copy,origin)]
    if(issues.length)return issues.join(' ')
  }
  const path='/'+encodeURIComponent(state.latest.id)
  try{
    if(action!=='submit'){
      const remote=await templateApi('GET',path)
      state=reconcile(state,remote,channel)
      if(action==='refresh'||state.latest.status!=='PENDING'){await save(state,remote);return ''}
      await save(state)
    }
    await save(reconcile(state,await templateApi('PUT',path+'/inspection',{comment:isOperational(key)?operational[key].reason:inspectionComment(key,state.latest.copy)}),channel))
    return ''
  }catch{return '검수 상태를 확인하지 못했어요. 상태를 다시 조회해 주세요.'}
}

type Asset={src:string,id:string,name:string}
const reportAsset:Asset={src:weeklyBanner,name:'weekly-report.jpg',id:''}
type Category={code:string,name:string}
function configured(teacher:string){
  return !!(teacher===process.env.COURSE_REVIEW_TEACHER_ID&&process.env.SOLAPI_API_KEY&&process.env.SOLAPI_API_SECRET)
}
async function resource(path:'/kakao/v2/templates/categories'|'/storage/v1/files',file?:string){
  const date=new Date().toISOString(),salt=randomBytes(16).toString('hex')
  const signature=createHmac('sha256',process.env.SOLAPI_API_SECRET!).update(date+salt).digest('hex')
  const result=await fetch('https://api.solapi.com'+path,{method:file?'POST':'GET',cache:'no-store',redirect:'error',
    signal:AbortSignal.timeout(12000),headers:{'Content-Type':'application/json',
      Authorization:'HMAC-SHA256 apiKey='+process.env.SOLAPI_API_KEY+', date='+date+', salt='+salt+', signature='+signature},
    body:file?JSON.stringify({type:'ATA',file}):undefined})
  if(!result.ok)throw Error('SOLAPI')
  return result.json()
}
export async function reviewOptions(key:ReviewKey){
  const {teacher,db}=await noticeOwner()
  if(!isOperational(key)&&!Object.hasOwn(presets,key))throw Error('잘못된 알림')
  const row=await db.from('course_notice_settings').select('config').match({teacher_id:teacher,scope:'asset:'+key}).maybeSingle()
  if(row.error)throw row.error
  const asset:Asset|null=row.data?.config?.src?row.data.config:key==='weekly'?reportAsset:null
  const online=configured(teacher)
  let categories:Category[]=[]
  if(online){
    try{
      const list:Category[]=await resource('/kakao/v2/templates/categories')
      categories=list.filter(x=>/^\d{6}$/.test(x.code)&&typeof x.name==='string').map(({name,code})=>({name,code}))
    }catch{categories=[]}
  }
  return {asset,categories,online,hasOrigin:!!originFor(key),origin:originFor(key),channel:online?process.env.SOLAPI_KAKAO_PF_ID:undefined}
}
async function decodeBanner(file:File){
  if(file.size>500*1024)return null
  const buffer=Buffer.from(await file.arrayBuffer())
  const decoder=sharp(buffer,{limitInputPixels:16000000})
  const meta=await decoder.metadata().catch(()=>null)
  if(!meta||!['jpeg','png'].includes(meta.format)||meta.width<500||meta.width!==meta.height*2||(meta.pages??1)>1||(meta.orientation??1)>4)return null
  const bytes=await decoder.rotate().toBuffer()
  if(bytes.length>500*1024)return null
  const asset={src:'data:image/'+meta.format+';base64,'+bytes.toString('base64'),name:file.name.slice(0,100),id:''}
  return asset
}
export async function attachBanner(key:TalkKey,data:FormData,config:Config){
  const {teacher,db}=await noticeOwner()
  if(!Object.hasOwn(presets,key)||!validConfig(config))return null
  const file=data.get('file')
  const asset=data.get('remove')==='yes'?(key==='weekly'?reportAsset:{src:'',name:'',id:''}):file instanceof File?await decodeBanner(file):null
  if(!asset)return null
  const common={teacher_id:teacher,updated_at:new Date().toISOString()}
  const result=await db.from('course_notice_settings').upsert([
    {...common,scope:'all',config},
    {...common,scope:'asset:'+key,config:asset}
  ])
  if(result.error)throw result.error
  revalidatePath('/notifications')
  return asset
}
export async function uploadBanner(key:TalkKey,expected:string){
  const {teacher,db}=await noticeOwner()
  if(!configured(teacher)||!Object.hasOwn(presets,key))return null
  const match={teacher_id:teacher,scope:'asset:'+key}
  const query=db.from('course_notice_settings').select('config,updated_at').match(match)
  const row=key==='weekly'?await query.maybeSingle():await query.single()
  if(row.error)return null
  const asset:Asset|undefined=row.data?.config?.src?row.data.config:key==='weekly'?reportAsset:undefined
  if(!asset||asset.src!==expected||asset.id)return null
  const bytes=key==='weekly'&&asset.src===weeklyBanner
    ?(await readFile(join(process.cwd(),'public/course/weekly-report.jpg'))).toString('base64')
    :asset.src.split(',')[1]
  if(!bytes)return null
  const result=await resource('/storage/v1/files',bytes)
  if(!/^[\w-]{1,100}$/.test(result.fileId||''))return null
  const next={...asset,id:result.fileId}
  const table=db.from('course_notice_settings')
  const saved=row.data
    ?await table.update({config:next,updated_at:new Date().toISOString()}).match(match).eq('updated_at',row.data.updated_at).select('scope').single()
    :await table.insert({...match,config:next})
  return saved.error?null:next
}

async function channelTemplates(channelId:string){
  const params=new URLSearchParams({channelId,limit:'100'})
  const all:Remote[]=[]
  for(let page=0;page<5;page++){
    const result=await templateApi<{templateList:Remote[];nextKey?:string}>('GET','?'+params)
    all.push(...result.templateList.filter(t=>!t.isDeleted&&t.channelId===channelId))
    if(!result.nextKey)break
    params.set('startKey',result.nextKey)
  }
  return all
}
type ImportKey=OperationalKey|'invite'|'guardian'
function importCopy(key:ImportKey,r:Remote,channel:string,origin:string){
  if(isOperational(key))return remoteMessage(key,r,channel)
  const b=r.buttons?.[0],url=b?.linkMo??'',label=b?.buttonName??''
  if(r.messageType!=='BA'||r.emphasizeType!=='NONE'||!r.content?.trim()||r.content.length>1000||
    !/^\d{6}$/.test(r.categoryCode??'')||r.buttons?.length!==1||b?.buttonType!=='WL'||
    !validSignupButton({label,url})||new URL(url).origin!==origin||(b.linkPc&&b.linkPc!==url))return
  const copy={content:r.content,format:'plain' as const,title:'',button:label,url}
  if(!inspectionIssues(key,copy,origin).length)return copy
}

export async function existingTemplates(key:ImportKey){
  const {teacher}=await noticeOwner()
  const channel=process.env.SOLAPI_KAKAO_PF_ID
  if(!configured(teacher)||!channel||(!isOperational(key)&&key!=='invite'&&key!=='guardian'))return []
  return (await channelTemplates(channel)).flatMap(t=>{
    const copy=importCopy(key,t,channel,originFor(key))
    return copy?[{id:t.templateId,status:t.status,copy}]:[]
  })
}

export async function saveMessageDraft(key:OperationalKey,draft:MessageDraft){
  const {teacher,db}=await noticeOwner()
  if(!isOperational(key)||teacher!==process.env.COURSE_REVIEW_TEACHER_ID||
    typeof draft.content!=='string'||draft.content.length>1000||typeof draft.button!=='string'||draft.button.length>14||
    typeof draft.category!=='string'||draft.category&&!/^\d{6}$/.test(draft.category))throw Error('문구 확인 필요')
  const {content,button,category}=draft
  const {error}=await db.from('course_notice_settings').upsert({teacher_id:teacher,scope:'draft:'+key,config:{content,button,category},updated_at:new Date().toISOString()})
  if(error)throw error
  revalidatePath('/notifications')
}
