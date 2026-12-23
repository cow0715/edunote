import 'server-only'
import { cookies } from 'next/headers'
import { createHash, randomBytes } from 'node:crypto'
import { cache } from 'react'
import { getAuth, getTeacherId } from '@/lib/api'
import { createServiceClient } from '@/lib/supabase/service'

export const sessionCookie = 'edunote_course'
export const cookieOptions = { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax' as const, path: '/' }
export const courseToken = () => randomBytes(24).toString('base64url')
export const hashToken = (token: string) => createHash('sha256').update(token).digest('hex')

export const courseIdentity = cache(async () => {
  const value = (await cookies()).get(sessionCookie)?.value
  if (!value) return null
  const db = createServiceClient()
  const { data, error } = await db.from('course_session').select('kakao_id').eq('token_hash', hashToken(value)).gt('expires_at', new Date().toISOString()).maybeSingle()
  if (error) throw error
  return data?.kakao_id as string | undefined ?? null
})

export const studentAccount = cache(async () => {
  const account = await courseIdentity()
  if (!account) return null
  const { data, error } = await createServiceClient().from('course_membership').select('student_id').eq('kakao_id', account).not('student_id','is',null).maybeSingle()
  if (error) throw error
  return data?.student_id as string | undefined ?? null
})

export const enrollmentStarts = cache(async (studentId: string) => {
  const { data, error } = await createServiceClient().from('class_student').select('class_id,joined_at,class!inner(archived_at)').eq('student_id',studentId).is('left_at',null).is('class.archived_at',null).lte('joined_at',new Date().toISOString())
  if (error) throw error
  const kst=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Seoul'})
  return new Map<string,string>((data ?? []).map(row=>[String(row.class_id),kst.format(new Date(row.joined_at))]))
})

export const activeClasses = cache(async (studentId:string)=>[...(await enrollmentStarts(studentId)).keys()])

export const canStartExam = cache(async (studentId:string,classId:string,day:string,weekId?:string,kind?:'mock'|'vocab'|'material')=>{
  const start=(await enrollmentStarts(studentId)).get(classId)
  if(!start||!day)return false
  if(day>=start)return true
  if(!weekId||!kind)return false
  const extra=await createServiceClient().from('course_week_extra').select('mock,vocab,material').eq('student_id',studentId).eq('week_id',weekId).maybeSingle()
  if(extra.error)throw extra.error
  return !!extra.data?.[kind]
})

export async function staffClasses(assistantOnly = false) {
  const auth = await getAuth()
  const teacher = !assistantOnly && auth?.user && !auth.user.app_metadata?.assistant && await getTeacherId(auth.supabase,auth.user.id)
  const db = createServiceClient()
  let classes = db.from('class').select('id,name,learning_mode').is('archived_at',null).order('name')
  if (teacher) classes = classes.eq('teacher_id',teacher)
  else {
    if (!auth.user?.app_metadata?.assistant) return { teacher: false, classes: [] }
    const {data,error}=await db.from('assistant_account').select('teacher_id,class_ids').eq('auth_id',auth.user.id).maybeSingle()
    if(error)throw error
    if(!data?.class_ids.length)return {teacher:false, classes:[]}
    classes=classes.eq('teacher_id',data.teacher_id).in('id',data.class_ids)
  }
  const { data, error } = await classes
  if (error) throw error
  return { teacher: !!teacher, ownerId:teacher||null, classes: data ?? [] }
}
