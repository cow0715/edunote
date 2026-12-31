import { createHash } from 'node:crypto'
import { createClient } from '@supabase/supabase-js'
import { beforeEach, expect, it, vi } from 'vitest'
import { POST } from '@/app/api/course/packages/[classId]/[weekId]/route'
import { WeekMockExams } from '@/components/course/week-mock-exams'
import { courseAction } from '@/app/course/actions'
import { parseCoursePackage } from '@/lib/course-package'
import type { CourseItem } from '@/lib/course-exam'
import type { CourseTag } from '@/lib/course-taxonomy'

vi.mock('server-only',()=>({}))

const staff=vi.hoisted(()=>({teacher:true,classes:[{id:'class'}]}))
const load=vi.hoisted(()=>vi.fn<(classId:string)=>Promise<CourseTag[]>>())
vi.mock('@/components/course/week-student-table',()=>({WeekStudentTable:()=>null}))
vi.mock('@/components/course/retry-panel',()=>({RetryPanel:()=>null}))
vi.mock('@/components/course/package-upload',()=>({PackageUpload:()=>null}))
vi.mock('@/components/course/action-form',()=>({ActionForm:()=>null}))
vi.mock('@/components/course/refresh-status',()=>({RefreshStatus:()=>null}))
vi.mock('@/lib/course-access',()=>({staffClasses:async()=>staff}))
vi.mock('@/lib/course-taxonomy-server',()=>({loadClassTags:load}))
vi.mock('@/lib/course-retry-delivery',()=>({}))
vi.mock('next/cache',()=>({revalidatePath:vi.fn()}))
vi.mock('@/lib/supabase/service',()=>({createServiceClient:()=>db}))
vi.mock('@/lib/services/course-roster',()=>({addExam:(_group:string,row:object)=>db.from('course_exam').insert(row)}))

const tags: CourseTag[]=[
  {id:'tag-a',name:'순서 정하기',code:'order',categoryId:'category',categoryName:'글의 흐름'},
  {id:'tag-b',name:'삽입 위치',code:'insert',categoryId:'category',categoryName:'글의 흐름'},
]
const fixture = {
  format:'chu-typeset-export',version:1,material:{kind:'half_mock',name:'sample',title:'하프 1회'},
  items:Array.from({length:12},(_,i)=>({
    seat:i+1,question_type:i===0?'미정 유형 1':i===1?'insert':'order',points:2,answer:1,
    layout:[{t:'stem',html:'예시'}],explanation:{unit:String(i+1),answer:[1],text:'해설'},
  })),
}
type SavedExam = {items: CourseItem[]; package_digest?:string; package_review?:unknown}
const exams: SavedExam[]=[]
let conflict=false
const db=createClient('http://localhost:54321','fixture',{global:{fetch:async(input,init)=>{
  const url=new URL(String(input))
  const p=url.searchParams
  if(url.pathname.endsWith('/week')) {
    return Response.json(p.get('id')==='eq.week' && p.get('class_id')==='eq.class' ? [{id:'week'}] : [])
  }
  if(url.pathname.endsWith('/course_exam_recipient') || url.pathname.endsWith('/course_attempt'))return Response.json([])
  if(!url.pathname.endsWith('/course_exam')) throw new Error('unexpected request')
  if(init?.method==='POST'){
    if(exams.length)return Response.json({code:'23505',message:'duplicate'},{status:409})
    exams.push(JSON.parse(String(init.body)))
    return new Response(null,{status:201})
  }
  if(p.get('week_id')!=='eq.week')return Response.json([])
  if(p.has('order'))return Response.json(exams.map(exam=>({...exam,id:'exam'})))
  if(p.has('package_name'))return Response.json(exams)
  if(p.get('id')!=='eq.exam')return Response.json([])
  if(init?.method==='PATCH'){
    const patch=JSON.parse(String(init.body))
    expect(Object.keys(patch)).toEqual(['items'])
    expect(p.get('items->0->>tagId')).toBe('is.null')
    expect(p.get('items->1->>tagId')).toBe('eq.tag-b')
    expect(p.has('items')).toBe(false)
    if(conflict)return Response.json([])
    Object.assign(exams[0],patch)
    return Response.json([{id:'exam'}])
  }
  return Response.json(exams)
}}})

function upload() {
  const body=new FormData()
  body.set('manifest',new File([JSON.stringify(fixture)],'data.json'))
  return POST(new Request('http://localhost/package',{method:'POST',body}),{params:Promise.resolve({classId:'class',weekId:'week'})})
}

async function assign(fields:Record<string,string>){
  const form=new FormData()
  for (const [name,value] of Object.entries({op:'examTypes',weekId:'week',classId:'class',exam:'exam',...fields})) form.set(name,value)
  return courseAction({ok:false,message:''},form)
}

beforeEach(()=>{
  staff.teacher=true
  conflict=false
  exams.length=0
  load.mockReset().mockResolvedValue(tags)
})

it('가져오기는 원본의 유형명과 해시를 보존하고 강사 유형 ID만 추가한다',async()=>{
  const response=await upload()
  expect(response.status).toBe(201)
  expect((await response.json()).message).toContain('1문항의 유형')
  expect(load).toHaveBeenCalledWith('class')
  const saved=exams[0]
  expect(saved.items[0]).toEqual({answer:1,points:2,type:'미정 유형 1'})
  expect(saved.items[1]).toEqual({answer:1,points:2,type:'삽입',tagId:'tag-b'})
  expect(saved.items[2]).toEqual({answer:1,points:2,type:'순서',tagId:'tag-a'})
  const pkg=parseCoursePackage(fixture)
  const digest=createHash('sha256').update(JSON.stringify([pkg.material,pkg.keys,{items:pkg.items,tokens:pkg.tokens,assets:{}}])).digest('hex')
  expect(saved.package_digest).toBe(digest)
  load.mockResolvedValue(tags.map(t=>({...t,id:'new-'+t.id})))
  expect((await upload()).status).toBe(200)
  expect(exams).toHaveLength(1)
  expect(saved.items[1].tagId).toBe('tag-b')
})

it('미연결 유형만 수동 지정하고 정답·배점·해설·등록 해시는 그대로 둔다',async()=>{
  await upload()
  const original=structuredClone(exams[0])
  const saved=await assign({tagId0:'tag-a',answer0:'3',points0:'3',type0:'덮어쓰기'})
  expect(saved.ok).toBe(true)
  original.items[0].tagId='tag-a'
  expect(exams[0]).toEqual(original)
  expect((await assign({tagId0:'tag-b'})).ok).toBe(false)
  expect(exams[0]).toEqual(original)
})

it('타 강사 유형 지정, 동시 수정, 조교의 유형 변경을 막는다',async()=>{
  await upload()
  expect((await assign({tagId0:'foreign'})).ok).toBe(false)
  expect((await assign({exam:'another',tagId0:'tag-a'})).ok).toBe(false)
  conflict=true
  expect((await assign({tagId0:'tag-a'})).message).toContain('새로고침')
  conflict=false
  staff.teacher=false
  expect((await assign({tagId0:'tag-a'})).ok).toBe(false)
  expect((await upload()).status).toBe(403)
  expect(exams[0].items[0].tagId).toBeUndefined()
})

it('분류를 불러오지 못하면 패키지를 미연결로 저장하지 않는다',async()=>{
  load.mockRejectedValue(new Error('query failed'))
  expect((await upload()).status).toBe(500)
  expect(exams).toHaveLength(0)
})

it.each([true,false])('주차 결과표는 가져온 문항에도 현재 강사 설정명을 적용한다 (teacher=%s)',async teacher=>{
  expect((await upload()).status).toBe(201)
  load.mockReset().mockResolvedValue(tags.map(tag=>({...tag,name:'변경된 '+tag.name})))
  const result=await WeekMockExams({classId:'class',weekId:'week',teacher,resultsOnly:true})
  expect(load).toHaveBeenCalledWith('class')
  expect(result.props.exams[0].items[1]).toMatchObject({tagId:'tag-b',type:'변경된 삽입 위치',answer:1,points:2})
  expect(exams[0].items[1].type).toBe('삽입')
})

it('조교 결과표도 유형 조회 실패 시 오류를 숨기지 않는다',async()=>{
  load.mockRejectedValue(new Error('유형 조회 오류'))
  await expect(WeekMockExams({classId:'class',weekId:'week',teacher:false,resultsOnly:true})).rejects.toThrow('유형 조회 오류')
})
