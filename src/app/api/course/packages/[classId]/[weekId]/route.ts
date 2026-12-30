import { NextResponse } from 'next/server'
import { createHash } from 'node:crypto'
import { revalidatePath } from 'next/cache'
import { staffClasses } from '@/lib/course-access'
import { parseCoursePackage, PACKAGE_BYTE_LIMIT } from '@/lib/course-package'
import { courseItemTag } from '@/lib/course-exam'
import { loadClassTags } from '@/lib/course-taxonomy-server'
import { createServiceClient } from '@/lib/supabase/service'

const reject = (error:string,status:number) => NextResponse.json({error},{status})

export async function POST(request: Request, {params}: {params:Promise<{classId:string;weekId:string}>}) {
  const {classId,weekId} = await params
  if (request.headers.get('content-type')?.split(';')[0].trim() === 'application/json') {
    const input = await request.json().catch(() => null)
    const { submitGrading } = await import('@/lib/materials/grading.server')
    return submitGrading({ op: 'assign', materialId: input?.materialId, targets: [{ classId, weekId }] })
  }
  const staff = await staffClasses()
  if (!staff.teacher || !staff.classes.some(c => c.id === classId)) return reject('담당 강사만 등록할 수 있습니다.',403)
  const db = createServiceClient()
  const week = await db.from('week').select('id').eq('id',weekId).eq('class_id',classId).maybeSingle()
  if (week.error) return reject('주차 확인에 실패했습니다.',500)
  if (!week.data) return reject('이 반의 주차를 찾을 수 없습니다.',404)
  if (Number(request.headers.get('content-length')) > PACKAGE_BYTE_LIMIT+100_000) return reject('패키지가 4MB를 초과합니다.',413)
  let course
  const assets: Record<string,string> = Object.create(null)
  try {
    const form = await request.formData()
    const manifest = form.get('manifest')
    if (!(manifest instanceof File) || manifest.size > PACKAGE_BYTE_LIMIT) return reject('data.json 파일을 확인해 주세요.',400)
    course = parseCoursePackage(JSON.parse(await manifest.text()))
    let bytes = manifest.size
    for (const path of course.figures) {
      const asset = form.get('asset:'+path)
      if (!(asset instanceof File)) return reject('도표 파일이 없습니다. 회차 폴더를 선택해 주세요. '+path,400)
      bytes += asset.size
      if (bytes > PACKAGE_BYTE_LIMIT) return reject('패키지가 4MB를 초과합니다.',413)
      const svg = await asset.text()
      if (!/<svg[\s>]/i.test(svg)) return reject('SVG 도표를 확인해 주세요. '+path,400)
      assets[path] = 'data:image/svg+xml;base64,'+Buffer.from(svg).toString('base64')
    }
  } catch (error) {
    return reject(error instanceof Error ? error.message : '패키지를 읽을 수 없습니다.',400)
  }
  const review = {items:course.items,tokens:course.tokens,assets,...(course.textStyles && {text_styles:course.textStyles})}
  const digest = createHash('sha256').update(JSON.stringify([course.material,course.keys,review])).digest('hex')
  // The same source package remains a duplicate after a teacher renames or reassigns tags.
  const key = course.material.name
  let tags
  try {
    tags = await loadClassTags(classId)
  } catch {
    return reject('문제 유형을 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.',500)
  }
  const items = course.keys.map((item,index) => {
    const tagId = courseItemTag(item, tags, course.keys.length, index)
    return {...item, ...(tagId && {tagId})}
  })
  const saved = await db.from('course_exam').insert({week_id:weekId,title:course.material.title,items,
    package_name:key,package_digest:digest,package_review:review})
  if (saved.error?.code === '23505') {
    const previous = await db.from('course_exam').select('package_digest').eq('week_id',weekId).eq('package_name',key).maybeSingle()
    if (previous.data?.package_digest === digest) return NextResponse.json({message:'이 주차에 이미 등록된 패키지입니다.'})
    return reject('이름이 같은 회차에 다른 내용이 등록되어 있습니다. 수정본은 material.name에 판본을 구분해 주세요.',409)
  }
  if (saved.error) return reject('저장에 실패했습니다. 패키지 마이그레이션 적용 여부를 확인해 주세요.',500)
  revalidatePath('/course/manage')
  revalidatePath('/share/[token]','page')
  const missing = tags.length ? items.filter(item => !item.tagId).length : 0
  const hint = missing ? ' 아래에서 '+missing+'문항의 유형을 선택해 주세요.' : ''
  return NextResponse.json({message:course.material.title+' · '+course.keys.length+'문항을 등록했습니다.'+hint}, {status:201})
}
