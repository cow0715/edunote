import { getAuth, getTeacherId, err, ok } from '@/lib/api'

export async function GET() {
  const { supabase, user } = await getAuth()
  if (!user) return err('인증 필요', 401)

  const teacherId = await getTeacherId(supabase, user.id)
  if (!teacherId) return err('강사 없음', 404)

  const { data, error } = await supabase
    .from('concept_tag')
    .select('*, concept_category(*)')
    .eq('teacher_id', teacherId).eq('exam_scope','legacy')
    .order('sort_order')

  if (error) return err(error.message, 500)
  return ok(data)
}

export async function POST(request: Request) {
  const { supabase, user } = await getAuth()
  if (!user) return err('인증 필요', 401)

  const teacherId = await getTeacherId(supabase, user.id)
  if (!teacherId) return err('강사 없음', 404)

  const { name, concept_category_id, sort_order } = await request.json()
  if (concept_category_id) {
    const { data } = await supabase.from('concept_category').select('id').eq('id',concept_category_id)
      .eq('teacher_id',teacherId).eq('exam_scope','legacy').maybeSingle()
    if (!data) return err('내신 대분류를 확인해 주세요.',400)
  }
  const { data, error } = await supabase
    .from('concept_tag')
    .insert({ exam_scope:'legacy', teacher_id: teacherId, name, concept_category_id: concept_category_id || null, sort_order })
    .select('*, concept_category(*)')
    .single()

  if (error) return err(error.message, 500)
  return ok(data)
}
