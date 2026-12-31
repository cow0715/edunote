import { postFiles, postLinks, type Attachment } from '@/components/homepage/studio/post-media'
import 'server-only'
import { z } from 'zod'
import { studentAccount } from '@/lib/course-access'
import { resolveShareToken } from '@/lib/share-access'
import { createServiceClient } from '@/lib/supabase/service'
import { imageBucket, isAsset, isFile } from '@/components/homepage/studio/asset-keys'

type Db = ReturnType<typeof createServiceClient>
type Student = {id: string; teacher_id: string}
type Child = Student & {mother_phone: string | null; father_phone: string | null}

// Share supplies its own server-side parent check. A share token alone is never a login.
type Guardian = {
  token: string
  canReadReport: (student: Child, parentOnly: true) => Promise<boolean>
}

const headers = {
  'Cache-Control': 'private, no-store',
  'Cross-Origin-Resource-Policy': 'same-origin',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
}

function reject(status: 401 | 403 | 404 | 503) {
  return new Response(null, {status, headers})
}

async function currentStudent(db: Db, guardian?: Guardian): Promise<Student | null> {
  if (guardian !== undefined) {
    if (!guardian || !isAsset(guardian.token) || typeof guardian.canReadReport !== 'function') return null
    const found = await resolveShareToken<Child>(db, guardian.token, 'id,teacher_id,mother_phone,father_phone')
    if (found.status !== 'ok' || await guardian.canReadReport(found.student, true) !== true) return null
    return found.student
  }

  const id = await studentAccount()
  if (!id) return null
  const {data, error} = await db.from('student').select('id,teacher_id').eq('id', id).maybeSingle()
  if (error) throw error
  return data
}

const postId = /^[a-zA-Z0-9_-]{1,160}$/
const record = z.object({
  id: z.string().regex(postId),
  teacher_id: z.string(),
  scope: z.enum(['all', 'classes']),
  class_ids: z.array(z.string()),
  parents: z.boolean(),
  body: z.object({
    id: z.string(),
    section: z.enum(['notice', 'resource']),
    visible: z.literal(true),
    title: z.string(),
    text: z.string(),
    link: z.string().optional(),
    extraLinks: z.array(z.string()).optional(),
    extraFiles: z.array(z.object({file: z.string(), filename: z.string()})).optional(),
    image: z.string().optional(),
    alt: z.string().optional(),
    photos: z.array(z.object({image: z.string(), alt: z.string().optional()})).optional(),
    fields: z.object({
      category: z.string().optional(), date: z.string().optional(), pin: z.string().optional(),
      file: z.string().optional(), filename: z.string().optional(),
    }).optional(),
  }),
})

type Post = z.infer<typeof record>['body']

// Unlike historical report access, only current classes owned by the student's teacher count.
async function allowedPosts(db: Db, guardian?: Guardian, id?: string) {
  const student = await currentStudent(db, guardian)
  if (!student) return reject(401)
  return studentPosts(db,student,!!guardian,id)
}

export async function previewPosts(student:Student,parent:boolean) {
  const posts=await studentPosts(createServiceClient(),student,parent)
  if(posts instanceof Response)return []
  return posts.map(summary).map(({id,section,title,text,category,date,pinned,file,extraFiles,link,extraLinks,images})=>
    ({id,section,title,text,category,date,pinned,file,extraFiles,
      linkCount:Number(!!link)+(extraLinks?.length??0),imageCount:images.length})).sort((a,b)=>
      Number(b.pinned)-Number(a.pinned)||b.date.localeCompare(a.date)||a.id.localeCompare(b.id))
}

async function studentPosts(db:Db, student:Student, guardian:boolean, id?:string) {
  const enrollment = await db.from('class_student')
    .select('class_id,class!inner(archived_at,teacher_id,teacher!inner(approval_status))')
    .eq('student_id', student.id).is('left_at', null).lte('joined_at', new Date().toISOString())
    .eq('class.teacher_id', student.teacher_id).is('class.archived_at', null)
    .eq('class.teacher.approval_status', 'approved')
  if (enrollment.error) throw enrollment.error
  const classes = new Set(enrollment.data.map(row => row.class_id))
  if (!classes.size) return reject(403)

  let query = db.from('homepage_course_post').select('id,teacher_id,body,scope,class_ids,parents')
    .eq('teacher_id', student.teacher_id)
  if (guardian) query = query.eq('parents', true)
  if (id !== undefined) query = query.eq('id', id)
  const {data, error} = await query
  if (error) throw error

  const posts: Post[] = []
  for (const value of data) {
    const parsed = record.safeParse(value)
    if (!parsed.success) continue
    const row = parsed.data
    if (row.id !== row.body.id || row.teacher_id !== student.teacher_id || (guardian && !row.parents)) continue
    if (row.scope === 'all' ? row.class_ids.length !== 0 : !row.class_ids.some(c => classes.has(c))) continue
    posts.push(row.body)
  }
  return posts
}

function pictures(post: Post) {
  return [{image: post.image, alt: post.alt}, ...(post.photos ?? [])].flatMap(({image, alt}) =>
    image && (isFile(image) || isAsset(image)) ? [{image, alt: alt || post.title}] : [])
}

function attachment({file: key, filename}: Attachment) {
  if (!key || !isAsset(key.slice(0, -4))) return null
  const type = key.slice(-4) === '.pdf' ? 'pdf' : key.slice(-4) === '.mp3' ? 'mp3' : null
  if (!type) return null
  const name = filename.trim()
  const valid = name && name !== key && name.toLowerCase().endsWith('.' + type) &&
    name.length <= 200 && !/[/\\\r\n]/.test(name)
  return {name: valid ? name : '자료.' + type, type}
}

// Explicit projection only. Keep all object keys, audience rules and personal data server-side.
function summary(post: Post) {
  const [link = '', ...extraLinks] = postLinks(post).filter(url => !url.includes('/storage/v1/'))
  const [file = null, ...extraFiles] = postFiles(post).flatMap(entry => {
    const info = attachment(entry)
    return info ? [info] : []
  })
  return {
    id: post.id, section: post.section, title: post.title, text: post.text,
    category: post.fields?.category ?? '', date: post.fields?.date ?? '', pinned: post.fields?.pin === 'yes',
    link, file,
    ...(extraLinks.length && {extraLinks}),
    ...(extraFiles.length && {extraFiles}),
    images: pictures(post).map(({alt}, index) => ({asset: 'image-' + index, alt})),
  }
}

export async function courseBoard(guardian?: Guardian) {
  try {
    const posts = await allowedPosts(createServiceClient(), guardian)
    if (posts instanceof Response) return posts
    const items = posts.map(summary).sort((a, b) =>
      Number(b.pinned) - Number(a.pinned) || b.date.localeCompare(a.date) || a.id.localeCompare(b.id))
    return Response.json({posts: items}, {headers})
  } catch {
    return reject(503)
  }
}

async function download(db: Db, bucket: string, key: string) {
  const {data, error} = await db.storage.from(bucket).download(key)
  if (error || !data) throw new Error()
  return data.stream()
}

async function picture(db: Db, image: string) {
  if (isFile(image)) return download(db, imageBucket, image)
  // Older WebP images use a UUID in homepage_media instead of a storage object.
  const {data, error} = await db.from('homepage_media').select('data').eq('id', image).maybeSingle()
  if (error || typeof data?.data !== 'string' || !data.data.startsWith('data:image/webp;base64,')) throw new Error()
  return new Uint8Array(Buffer.from(data.data.split(',')[1], 'base64'))
}

// Every download starts with a fresh authorization check. The caller only selects a slot on this post.
export async function courseBoardAsset(id: string, asset: string, guardian?: Guardian) {
  if (!postId.test(id) || (asset !== 'file' && !/^file-[1-9]\d*$/.test(asset) && !/^image-(0|[1-9]\d*)$/.test(asset))) return reject(404)
  try {
    const db = createServiceClient()
    const posts = await allowedPosts(db, guardian, id)
    if (posts instanceof Response) return posts
    const post = posts.find(item => item.id === id)
    if (!post) return reject(404)

    if (asset.startsWith('file')) {
      const index = asset === 'file' ? 0 : Number(asset.slice(5))
      const entry = postFiles(post).filter(attachment)[index]
      const file = entry && attachment(entry)
      if (!file) return reject(404)
      const name = encodeURIComponent(file.name).replaceAll("'", '%27')
      return new Response(await download(db, 'homepage-files', entry.file), {headers: {
        ...headers,
        'Content-Type': file.type === 'pdf' ? 'application/pdf' : 'audio/mpeg',
        'Content-Disposition': 'attachment; filename="course.' + file.type + '"; filename*=UTF-8\'\'' + name,
      }})
    }

    const photo = pictures(post)[Number(asset.slice(6))]
    if (!photo) return reject(404)
    return new Response(await picture(db, photo.image), {headers: {...headers, 'Content-Type': 'image/webp'}})
  } catch {
    return reject(503)
  }
}
