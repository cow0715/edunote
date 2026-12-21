import { beforeEach, expect, it, vi } from 'vitest'
import { createClient } from '@supabase/supabase-js'
import { GET, POST } from '@/app/api/concept-tags/route'
import { PUT, DELETE } from '@/app/api/concept-tags/[id]/route'
import { POST as reset } from '@/app/api/concept-tags/seed-defaults/route'
import { GET as groups, POST as addGroup } from '@/app/api/concept-categories/route'
import { PUT as editGroup, DELETE as deleteGroup } from '@/app/api/concept-categories/[id]/route'

const teacher = 'our-teacher'
const areaId='00000000-0000-4000-8000-000000000001'
const tagId='00000000-0000-4000-8000-000000000002'
const oldId='00000000-0000-4000-8000-000000000003'
const foreignId='00000000-0000-4000-8000-000000000004'
const active={teacher_id:teacher,exam_scope:'csat',name:'글의 흐름',sort_order:0,id:areaId}
const existing={...active,exam_scope:'legacy',id:oldId}
const foreign={...active,id:foreignId,teacher_id:'another-teacher'}
type Row=Record<string,unknown>
const tables:Record<string,Row[]>={}
const user=vi.hoisted(()=>({signedIn:true}))
const db=createClient('http://localhost:54321','test',{global:{fetch:async(input,init)=>{
  const url=new URL(String(input))
  const rows=tables[url.pathname.split('/').at(-1)!]
  const match=rows.filter(r=>Array.from(url.searchParams).every(([key,value])=>
    key==='select'||key==='order'||value==='eq.'+r[key]))
  if(init?.method==='POST') {
    const row=JSON.parse(String(init.body))
    rows.push(row)
    return Response.json([row])
  }
  if(init?.method==='PATCH') {
    for(const row of match) Object.assign(row,JSON.parse(String(init.body)))
  }
  return Response.json(match)
}}})
vi.mock('@/lib/api',()=>({
  getAuth:async()=>({supabase:db,user:user.signedIn?{id:'staff'}:null}),
  getTeacherId:async()=>teacher,
  err:(error:string,status=400)=>Response.json({error},{status}),
  ok:(data:unknown)=>Response.json(data),
}))

beforeEach(()=>{
  user.signedIn=true
  tables.concept_category=[{...active},{...existing},{...foreign}]
  tables.concept_tag=[{...active,id:tagId,course_code:'insert',concept_category_id:areaId},{...existing},{...foreign}]
})

const read=(query='')=>new Request('http://localhost/api/concepts'+query)
const send=(body:object)=>new Request('http://localhost/api/concepts',{method:'POST',body:JSON.stringify(body)})
const params=(id:string)=>({params:Promise.resolve({id})})
const group={name:'바꾼 영역',sort_order:1}
const tag={...group,name:'문장 삽입',concept_category_id:areaId}

it('기존 편집기에 내신만, 문제 유형 설정에는 본인 분류만 노출한다',async()=>{
  for(const get of [GET,groups]){
    expect(await (await get(read())).json()).toEqual([existing])
    expect(await (await get(read('?scope=all'))).json()).toHaveLength(2)
    expect(await (await get(read('?scope=csat'))).json()).toHaveLength(1)
    expect((await get(read('?scope=foreign'))).status).toBe(400)
    user.signedIn=false
    expect((await get(read())).status).toBe(401)
    user.signedIn=true
  }
})

it('수능 분류만 수정하고, 소속 강사·영역과 원본 코드 변경을 검사한다',async()=>{
  expect((await editGroup(send(group),params(areaId))).status).toBe(200)
  expect((await PUT(send(tag),params(tagId))).status).toBe(200)
  expect(tables.concept_tag[0]).toMatchObject({name:tag.name,course_code:'insert',teacher_id:teacher})
  expect((await PUT(send({...tag,course_code:'other'}),params(tagId))).status).toBe(400)
  for(const id of [oldId,foreignId]){
    expect((await PUT(send(tag),params(id))).status).toBe(404)
    expect((await PUT(send({...tag,concept_category_id:id}),params(tagId))).status).toBe(400)
    expect((await editGroup(send(group),params(id))).status).toBe(404)
  }
  expect(tables.concept_tag.slice(1)).toEqual([existing,foreign])
})

it('등록 기본값과 이름 제한을 적용하고 오래된 화면의 초기화·삭제를 차단한다',async()=>{
  expect((await POST(send(tag))).status).toBe(400)
  expect((await POST(send({...tag,exam_scope:'csat'}))).status).toBe(200)
  expect((await addGroup(send({...group,exam_scope:'csat'}))).status).toBe(200)
  expect(tables.concept_tag.at(-1)).toMatchObject({teacher_id:teacher,exam_scope:'csat'})
  for(const name of [' ','a'.repeat(41)]) expect((await POST(send({...tag,exam_scope:'csat',name}))).status).toBe(400)
  for(const block of [reset,DELETE,deleteGroup]) expect(block().status).toBe(409)
})
