import { randomUUID } from 'node:crypto'
import { NextRequest, NextResponse } from 'next/server'
import sharp from 'sharp'
import { canSubmitQuestions, isAskEnabled, isAskRequest, readAskSession, logoutNonce } from '../ask-session'

function result(data: object, status = 200) {
  return NextResponse.json(data, { status, headers: { 'Cache-Control': 'private, no-store' } })
}
const unavailable = () => result({ error: '질문 서비스를 이용할 수 없습니다. 잠시 후 다시 시도해 주세요.' }, 503)

const pageSize = 20
const position = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2}))\|([a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12})$/

export async function GET(req: NextRequest) {
  if (!isAskEnabled()) return result({ login: false, logoutNonce: logoutNonce(req) })
  try {
    const account = await readAskSession(req)
    const canSubmit = canSubmitQuestions()
    if (!account) return result({ login: true, canSubmit })
    const cursors = req.nextUrl.searchParams.getAll('cursor')
    const query = account.db.from('homepage_question')
      .select('id,category,title,body,created_at,answer,requested_public,published')
      .eq('owner_key', account.owner).is('deleted_at', null).gt('expires_at', new Date().toISOString())
      .order('created_at', { ascending: false }).order('id', { ascending: false })
    if (cursors.length) {
      const value = cursors[0]
      const decoded = cursors.length === 1 && /^[\w-]{1,128}$/.test(value)
        ? position.exec(Buffer.from(value, 'base64url').toString('utf8')) : null
      if (!decoded || !Number.isFinite(Date.parse(decoded[1]))) return result({ error: '페이지를 다시 선택해 주세요.' }, 400)
      // Preserve Postgres microseconds at page boundaries.
      const [,date,id] = decoded
      query.or(`created_at.lt.${date},and(created_at.eq.${date},id.lt.${id})`)
    }
    const { data, error } = await query.limit(pageSize + 1)
    if (error || !data) return unavailable()
    const rows = data.slice(0, pageSize)
    const last = rows.at(-1)
    const nextCursor = data.length > pageSize && last
      ? Buffer.from(last.created_at + '|' + last.id).toString('base64url') : null
    return result({ rows, nextCursor, nonce: account.nonce, canSubmit })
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
  if (form.getAll('photo').length > 1) return result({error:'사진은 한 장만 첨부해 주세요.'},400)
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
  // Recheck the session under a lock after upload. An ambiguous network error may
  // mean a committed insert, so only the orphan sweep should remove those objects.
  const { data: saved, error: saveError } = await db.rpc('homepage_submit_question', {
    p_token_hash: account.tokenHash, p_owner: owner, p_category: category, p_title: title,
    p_body: body, p_photo: photo, p_public: requested,
  })
  if (saveError || saved === null) return unavailable()
  if (saved !== true) {
    if (photo) await storage.remove([photo])
    return result({error:'로그인이 만료되었습니다.'},401)
  }
  return result({ok:true},201)
}
