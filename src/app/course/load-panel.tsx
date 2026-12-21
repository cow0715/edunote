'use server'

import { CourseManagement } from '@/components/course/course-management'

export async function loadCoursePanel(classId: string, weekId: string | undefined, tab: string) {
  if (!['prep','work', 'results', 'mock', 'vocab', 'account'].includes(tab) || (!weekId && tab !== 'account')) {
    throw new Error('수업 메뉴를 확인해 주세요.')
  }
  return CourseManagement({ params: { classId, weekId, tab }, embedded: true })
}
