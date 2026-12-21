import { z } from 'zod'
import { err, getAuth, getTeacherId, ok } from '@/lib/api'

type Table = 'concept_category' | 'concept_tag'

const category = z.object({
  name: z.string().trim().min(1).max(40),
  sort_order: z.number().int().min(0).max(2147483647),
  exam_scope: z.literal('csat').optional(),
}).strict()
const tag = category.extend({concept_category_id:z.string().uuid()})

async function owner() {
  const {supabase,user} = await getAuth()
  if (!user) return {error:err('인증 필요',401)}
  const teacherId = await getTeacherId(supabase, user.id)
  if (!teacherId) return {error:err('강사 없음',403)}
  return {supabase,teacherId}
}

const projection = (table:Table) => table==='concept_tag' ? '*, concept_category(*)' : '*'

// Older school exam editors use URLs without a scope. Never send CSAT IDs to those forms.
export async function listConcepts(request:Request,table:Table) {
  const access = await owner()
  if (access.error) return access.error
  const scope = new URL(request.url).searchParams.get('scope') ?? 'legacy'
  if (!['all','csat','legacy'].includes(scope)) return err('분류 범위를 확인해 주세요.')
  let query = access.supabase.from(table).select(projection(table)).eq('teacher_id',access.teacherId)
  if (scope!=='all') query = query.eq('exam_scope',scope)
  const {data,error} = await query.order('sort_order').order('name')
  return error ? err('문제 유형을 불러오지 못했어요.',500) : ok(data)
}

export async function saveConcept(request:Request,table:Table,id?:string) {
  const access = await owner()
  if (access.error) return access.error
  const {supabase,teacherId} = access
  if (id !== undefined && !z.string().uuid().safeParse(id).success) return err('수정할 항목을 확인해 주세요.')
  const body = await request.json().catch(()=>null)
  const parsed = (table==='concept_tag'?tag:category).safeParse(body)
  if (!parsed.success || (!id && parsed.data.exam_scope !== 'csat')) return err('수능 분류와 이름을 확인해 주세요.')
  const {name,sort_order} = parsed.data
  const values: {name:string;sort_order:number;concept_category_id?:string} = {name,sort_order}
  if ('concept_category_id' in parsed.data && typeof parsed.data.concept_category_id === 'string') {
    const target = parsed.data.concept_category_id
    const {data,error} = await supabase.from('concept_category').select('id')
      .eq('teacher_id',teacherId).eq('exam_scope','csat').eq('id',target).maybeSingle()
    if (error) return err('영역을 확인하지 못했어요.',500)
    if (!data) return err('수능 영역을 다시 선택해 주세요.',400)
    values.concept_category_id = target
  }
  // Only the two user-editable fields and the parent may change. Keep import codes stable.
  const mutation = id
    ? supabase.from(table).update(values).eq('teacher_id',teacherId).eq('exam_scope','csat').eq('id',id)
    : supabase.from(table).insert({...values,teacher_id:teacherId,exam_scope:'csat'})
  const {data,error} = await mutation.select(projection(table))
  if (error?.code==='23505') return err('같은 이름이 이미 있어요.',409)
  if (error) return err('저장하지 못했어요. 다시 시도해 주세요.',500)
  if (!data?.length) return err('수정할 수 있는 수능 분류를 찾지 못했어요.',404)
  return ok(data[0])
}

export function keepConcepts() {
  return err('기존 성적과 문항 연결을 보존하기 위해 분류 삭제와 초기화를 지원하지 않아요.',409)
}
