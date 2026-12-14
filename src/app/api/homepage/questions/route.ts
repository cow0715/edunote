import { createHash, randomUUID } from 'node:crypto'
import { NextRequest, NextResponse } from 'next/server'
import sharp from 'sharp'
import { createServiceClient } from '@/lib/supabase/service'

function result(data:object, status=200){
  return NextResponse.json(data,{status,headers:{'Cache-Control':'private, no-store'}})
}
const hash=(v:string)=>createHash('sha256').update(v).digest('hex')

// The course session is deployed independently. No membership or student record is required.
async function identity(req: NextRequest){
  if(!process.env.COURSE_KAKAO_REST_KEY || !process.env.COURSE_KAKAO_REDIRECT_URI || !process.env.SUPABASE_SERVICE_ROLE_KEY)return null
  const db=createServiceClient()
  const token=req.cookies.get('edunote_course')?.value
  if(!token)return null
  const {data,error}=await db.from('course_session').select('kakao_id').eq('token_hash',hash(token)).gt('expires_at',new Date().toISOString()).maybeSingle()
  if(error || !data?.kakao_id)return null
  return {db,owner:hash('homepage-question:'+data.kakao_id)}
}

export async function GET(req:NextRequest){
  const account=await identity(req)
  if(!account){
    if(!process.env.COURSE_KAKAO_REST_KEY || !process.env.COURSE_KAKAO_REDIRECT_URI || !process.env.SUPABASE_SERVICE_ROLE_KEY)return result({login:false})
    const {error}=await createServiceClient().from('course_session').select('token_hash').limit(0)
    return result({login:!error})
  }
  const {data,error}=await account.db.from('homepage_question').select('id,category,title,body,created_at,answer,published').eq('owner_key',account.owner).order('created_at',{ascending:false}).limit(100)
  return error?result({error:'질문을 불러오지 못했습니다.'},503):result({rows:data})
}

export async function POST(req:NextRequest){
  if(req.headers.get('origin')!==req.nextUrl.origin || req.headers.get('x-homepage')!=='ask')return result({error:'요청을 확인해 주세요.'},403)
  const account=await identity(req)
  if(!account)return result({error:'카카오 로그인이 필요합니다.'},401)
  const {db,owner}=account
  if(Number(req.headers.get('content-length'))>3700000)return result({error:'사진은 3MB 이하만 가능합니다.'},413)
  const form=await req.formData().catch(()=>null)
  if(!form)return result({error:'질문 내용을 확인해 주세요.'},400)
  const title=String(form.get('title')||'').trim()
  const body=String(form.get('body')||'').trim()
  const category=String(form.get('category')||'')
  if(!title||!body||title.length>120||body.length>2500||!['학습','교재','수업','기타'].includes(category))return result({error:'제목과 질문 내용을 확인해 주세요.'},400)
  const {count,error}=await db.from('homepage_question').select('id',{head:true,count:'exact'}).eq('owner_key',owner).gte('created_at',new Date(Date.now()-3600000).toISOString())
  if(error||count===null)return result({error:'잠시 후 다시 시도해 주세요.'},503)
  if(count>=10)return result({error:'한 시간에 질문 10개까지 등록할 수 있습니다.'},429)
  const file=form.get('photo')
  const storage=db.storage.from('homepage-inquiries')
  let photo:string|null=null
  if(file instanceof File && file.size){
    if(file.size>3*1024*1024||!['image/jpeg','image/png','image/webp'].includes(file.type))return result({error:'3MB 이하 JPG, PNG, WebP만 가능합니다.'},400)
    const input=sharp(Buffer.from(await file.arrayBuffer()),{limitInputPixels:25000000})
    const meta=await input.metadata().catch(()=>null)
    if(!meta||!['jpeg','png','webp'].includes(meta.format||''))return result({error:'이미지 파일을 확인해 주세요.'},400)
    const bytes=await input.rotate().resize({width:1600,height:2000,fit:'inside',withoutEnlargement:true}).webp({quality:80}).toBuffer().catch(()=>null)
    if(!bytes || bytes.length>2097152)return result({error:'더 작은 사진으로 다시 시도해 주세요.'},400)
    photo=randomUUID()+'.webp'
    const upload=await storage.upload(photo,bytes,{contentType:'image/webp'})
    if(upload.error)return result({error:'첨부하지 못했습니다.'},503)
  }
  const saved=await db.from('homepage_question').insert({owner_key:owner,category,title,body,photo,requested_public:form.has('public')})
  if(saved.error){
    if(photo)await storage.remove([photo])
    return result({error:'등록하지 못했습니다. 다시 시도해 주세요.'},503)
  }
  return result({ok:true},201)
}
