'use server'
import {createHmac,randomBytes} from 'node:crypto'
import sharp from 'sharp'
import {revalidatePath} from 'next/cache'
import {isDeepStrictEqual} from 'node:util'
import {noticeOwner} from './notice-data'
import {defaults,validConfig,validSignupButton,type Config} from '@/lib/notice-center'
import {presets,type TalkKey} from '@/lib/talk-presets'
import {inspectionComment,inspectionIssues,templateOrigin} from '@/lib/talk-inspection'
import {preflight} from '@/lib/notice-planning'
import {copyFor,registration,reconcile,type Review,type Remote} from '@/lib/talk-review'

function originFor(key:TalkKey){
  return templateOrigin(key,{
    common:process.env.COURSE_REVIEW_ORIGIN,
    student:process.env.COURSE_REVIEW_STUDENT_ORIGIN,
    parent:process.env.COURSE_REVIEW_PARENT_ORIGIN,
  })
}

export async function reviewTalk(key:TalkKey,action:'submit'|'refresh'|'retry'|'import',n:number,shown:ReturnType<typeof copyFor>,category:string,image:string,templateId?:string){
  const {teacher,db}=await noticeOwner()
  const {SOLAPI_API_KEY:apiKey,SOLAPI_API_SECRET:secret,SOLAPI_KAKAO_PF_ID:channel}=process.env
  const origin=originFor(key)
  if(((action==='submit'||action==='retry')&&process.env.COURSE_ALIMTALK_REVIEW_RELEASE!=='approved')||teacher!==process.env.COURSE_REVIEW_TEACHER_ID||
    !apiKey||!secret||!channel||!Object.hasOwn(presets,key)||!['submit','refresh','retry','import'].includes(action))return '검수 연동이 잠겨 있습니다.'
  const match={teacher_id:teacher,scope:'review:'+key}
  const row=await db.from('course_notice_settings').select('config,updated_at').match(match).maybeSingle()
  if(row.error)throw row.error
  let stamp=row.data?.updated_at
  let state:Review|undefined=row.data?.config
  const stale='다른 작업이 반영됐어요. 새로고침해 주세요.'
  if((state?.latest.n??0)!==n)return stale
  async function save(config:Review){
    const updated_at=new Date(Math.max(Date.now(),stamp?Date.parse(stamp)+1:0)).toISOString()
    const table=db.from('course_notice_settings')
    const query=stamp?table.update({config,updated_at}).match(match).eq('updated_at',stamp):table.insert({...match,config,updated_at})
    const res=await query.select('updated_at').single()
    if(res.error)throw res.error
    stamp=res.data.updated_at
    revalidatePath('/notifications')
  }
  async function api<T=Remote>(method:string,path:string,body?:unknown):Promise<T>{
    const date=new Date().toISOString(),salt=randomBytes(16).toString('hex')
    const signature=createHmac('sha256',secret!).update(date+salt).digest('hex')
    const res=await fetch('https://api.solapi.com/kakao/v2/templates'+path,{method,headers:{'Content-Type':'application/json',
      Authorization:'HMAC-SHA256 apiKey='+apiKey+', date='+date+', salt='+salt+', signature='+signature},
      body:JSON.stringify(body),cache:'no-store',redirect:'error',signal:AbortSignal.timeout(12000)})
    if(!res.ok)throw Error('SOLAPI')
    return res.json()
  }
  if(action==='import'){
    if(state||!origin||(key!=='invite'&&key!=='guardian')||!templateId||!/^[\w-]{1,100}$/.test(templateId))return '가입 템플릿 코드와 기존 검수 이력을 확인하세요.'
    try{
      const params=new URLSearchParams({channelId:channel,limit:'20'})
      let remote:Remote|undefined
      for(let page=0;page<5&&!remote;page++){
        const result=await api<{templateList:Remote[];nextKey?:string}>('GET','/?'+params)
        remote=result.templateList.find(template=>!template.isDeleted&&(template.code===templateId||template.templateId===templateId))
        if(!result.nextKey)break
        params.set('startKey',result.nextKey)
      }
      if(!remote)return '이 채널에서 해당 템플릿 코드를 찾지 못했어요.'
      const button=remote.buttons?.[0]
      const url=button?.linkMo??''
      const label=button?.buttonName??''
      if(remote.channelId!==channel||remote.messageType!=='BA'||remote.emphasizeType!=='NONE'||!remote.content?.trim()||remote.content.length>1000||
        !/^\d{6}$/.test(remote.categoryCode??'')||remote.buttons?.length!==1||button?.buttonType!=='WL'||
        !validSignupButton({label,url})||new URL(url).origin!==origin||(button.linkPc&&button.linkPc!==url))return '이 채널의 해당 역할 로그인 버튼이 있는 가입 템플릿을 선택하세요.'
      const copy={content:remote.content,format:'plain' as const,title:'',button:label,url}
      const next=reconcile({latest:{n:1,id:remote.templateId,copy,category:remote.categoryCode!,image:'',origin,channel,status:'creating'}},remote,channel)
      await save(next)
      return ''
    }catch{return 'SOLAPI 템플릿을 연결하지 못했어요. 코드와 API 권한을 확인하세요.'}
  }
  if(action==='submit'){
    const ready=await reviewOptions(key)
    if(!ready.categories.some(item=>item.code===category)||image!==(shown.format==='image'?ready.asset?.id||'':''))return '목록에서 카테고리를 선택하고 이미지 등록 상태를 확인하세요.'
    if(state&&!['APPROVED','REJECTED'].includes(state.latest.status))return stale
    const base=await db.from('course_notice_settings').select('config').match({...match,scope:'all'}).maybeSingle()
    if(base.error)throw base.error
    const copy=copyFor(base.data?.config??defaults(),key)
    const problems=preflight(key,copy,category,!!ready.asset?.id,!!origin)
    problems.push(...inspectionIssues(key,copy,origin))
    if(problems.length)return problems.join(' ')
    if(!isDeepStrictEqual(copy,shown))return '먼저 최신 문구를 저장해 주세요.'
    if(state?.latest.status==='APPROVED'&&isDeepStrictEqual(copy,state.latest.copy)&&category===state.latest.category&&image===state.latest.image&&state.latest.origin===origin&&state.latest.channel===channel)return '이미 승인된 버전입니다.'
    state={approved:state?.approved,latest:{n:n+1,copy,status:'creating',category,image,origin,channel}}
    let payload
    try{payload=registration(key,state.latest,channel,origin)}catch{return '카테고리, 강조 형식, 이미지 ID와 HTTPS 연결 주소를 확인해 주세요.'}
    await save(state)
    try{
      state=reconcile(state,await api('POST','',payload),channel)
      await save(state)
    }catch{return '등록 결과가 불확실합니다. 중복 등록을 막았습니다. SOLAPI에서 확인하세요.'}
    if(state.latest.status!=='PENDING')return ''
  }
  if(!state?.latest.id||!['INSPECTING','PENDING'].includes(state.latest.status))return stale
  if(action==='retry'){
    if(state.latest.channel!==channel||state.latest.origin!==origin)return '등록 당시의 채널과 연결 주소를 SOLAPI에서 확인하세요.'
    const issues=[...preflight(key,state.latest.copy,state.latest.category,!!state.latest.image,!!origin),...inspectionIssues(key,state.latest.copy,origin)]
    if(issues.length)return issues.join(' ')
  }
  const path='/'+encodeURIComponent(state.latest.id)
  try{
    if(action!=='submit'){
      state=reconcile(state,await api('GET',path),channel)
      if(action==='refresh'||state.latest.status!=='PENDING'){await save(state);return ''}
      await save(state)
    }
    await save(reconcile(state,await api('PUT',path+'/inspection',{comment:inspectionComment(key,state.latest.copy)}),channel))
    return ''
  }catch{return '검수 상태를 확인하지 못했어요. 상태를 다시 조회해 주세요.'}
}

type Asset={src:string,id:string,name:string}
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
export async function reviewOptions(key:TalkKey){
  const {teacher,db}=await noticeOwner()
  if(!Object.hasOwn(presets,key))throw Error('잘못된 알림')
  const row=await db.from('course_notice_settings').select('config').match({teacher_id:teacher,scope:'asset:'+key}).maybeSingle()
  if(row.error)throw row.error
  const asset:Asset|null=row.data?.config?.src?row.data.config:null
  const online=configured(teacher)
  let categories:Category[]=[]
  if(online){
    try{
      const list:Category[]=await resource('/kakao/v2/templates/categories')
      categories=list.filter(x=>/^\d{6}$/.test(x.code)&&typeof x.name==='string').map(({name,code})=>({name,code}))
    }catch{categories=[]}
  }
  return {asset,categories,online,hasOrigin:!!originFor(key),origin:originFor(key),channel:process.env.SOLAPI_KAKAO_PF_ID}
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
  const asset=data.get('remove')==='yes'?{src:'',name:'',id:''}:file instanceof File?await decodeBanner(file):null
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
  const row=await db.from('course_notice_settings').select('config,updated_at').match(match).single()
  const asset:Asset=row.data?.config
  if(!row.data||!asset||asset.src!==expected||asset.id)return null
  const result=await resource('/storage/v1/files',asset.src.split(',')[1])
  if(!/^[\w-]{1,100}$/.test(result.fileId||''))return null
  const next={...asset,id:result.fileId}
  const saved=await db.from('course_notice_settings').update({config:next,updated_at:new Date().toISOString()}).match(match).eq('updated_at',row.data.updated_at).select('scope').single()
  return saved.error?null:next
}
