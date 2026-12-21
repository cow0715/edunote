import 'server-only'
import { cache } from 'react'
import { createServiceClient } from '@/lib/supabase/service'
import type { CourseTag } from '@/lib/course-taxonomy'

// Request-scoped deduplication only. Edits must be visible on the next report read.
export const loadCourseTags = cache(async (teacherId: string): Promise<CourseTag[]> => {
  const db = createServiceClient()
  const {data, error} = await db.from('concept_category')
    .select('id,name,concept_tag(id,name,course_code,sort_order)')
    .eq('teacher_id',teacherId).eq('exam_scope','csat')
    .eq('concept_tag.teacher_id',teacherId).eq('concept_tag.exam_scope','csat')
    .order('sort_order').order('name')
  if (error) throw error
  return data.flatMap(category=>category.concept_tag
    .sort((a,b)=>a.sort_order-b.sort_order || a.name.localeCompare(b.name,'ko'))
    .map(tag=>({
      id:tag.id, name:tag.name, code:tag.course_code,
      categoryId:category.id, categoryName:category.name,
    })))
})

export const loadClassTags = cache(async (classId: string): Promise<CourseTag[]> => {
  const {data,error}=await createServiceClient().from('class').select('teacher_id').eq('id',classId).single()
  if (error) throw error
  return loadCourseTags(data.teacher_id)
})
