import { randomUUID } from 'node:crypto'
import { NextRequest, NextResponse } from 'next/server'
import sharp from 'sharp'
import { canSubmitQuestions, isAskEnabled, isAskRequest, readAskSession } from '../ask-session'

function result(data: object, status = 200) {
  return NextResponse.json(data, { status, headers: { 'Cache-Control': 'private, no-store' } })
}
const unavailable = () => result({ error: '질문 서비스를 이용할 수 없습니다. 잠시 후 다시 시도해 주세요.' }, 503)

export async function GET(req: NextRequest) {
  if (!isAskEnabled()) return result({ login: false })
  try {
    const account = await readAskSession(req)
    if (!account) return result({ login: true })
    const { data, error } = await account.db.from('homepage_question')
      .select('id,category,title,body,created_at,answer,requested_public,published')
      .eq('owner_key', account.owner).order('created_at', { ascending: false }).limit(100)
    if (error) return unavailable()
    return result({ rows: data, nonce: account.nonce, canSubmit: canSubmitQuestions() })
  } catch {
    return unavailable()
  }
}

export async function POST(req: NextRequest) {
  if (!isAskRequest(req)) return result({ error: '요청을 확인해 주세요.' }, 403)
  if (!canSubmitQuestions()) return result({ error: '지금은 새 질문을 받지 않습니다.' }, 503)
  try {
    const account = await readAskSession(req)
    if (!account) return result({ error: '카카오 로그인이 필요합니다.' }, 401)
    if (req.headers.get('x-ask-nonce') !== account.nonce) return result({ error: '다시 로그인해 주세요.' }, 403)
    return await submit(req, account)
  } catch {
    return unavailable()
  }
}

async function submit(req: NextRequest, account: NonNullable<Awaited<ReturnType<typeof readAskSession>>>) {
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
  const consent = form.getAll('public')
  const requested = consent.length === 1 && consent[0] === '1'
  const saved = await db.from('homepage_question').insert({
    owner_key: owner, category, title, body, photo, requested_public: requested,
    ...(requested && { public_consent_at: new Date().toISOString(), public_consent_version: 'ask-v1' }),
  })
  if(saved.error){
    if(photo)await storage.remove([photo])
    return result({error:'등록하지 못했습니다. 다시 시도해 주세요.'},503)
  }
  return result({ok:true},201)
}
