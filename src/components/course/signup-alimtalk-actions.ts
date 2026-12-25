'use server'

import { staffClasses } from '@/lib/course-access'
import { createServiceClient } from '@/lib/supabase/service'
import { classSignupDelivery } from '@/lib/course-signup-alimtalk'
import { validSelection } from '@/lib/signup-dispatch'
import type { InviteRole } from '@/lib/notice-center'

async function delivery(classId: string, student: string, roles: InviteRole[], preview: boolean) {
  if (!validSelection(roles)) return null
  const staff = await staffClasses()
  if ((!staff.teacher && classId === 'all') || (staff.teacher && staff.ownerId !== process.env.COURSE_REVIEW_TEACHER_ID)) return null
  if (!staff.teacher && roles.some(role => role !== 'student')) return null
  const classes = staff.classes.map(row => row.id).filter(id => classId === 'all' || classId === id)
  if (!classes.length) return null
  const { data, error } = await createServiceClient().from('class_student').select('class_id')
    .eq('student_id', student).is('left_at', null).lte('joined_at', new Date().toISOString())
    .in('class_id', classes)
    .order('joined_at', { ascending: false }).limit(1).maybeSingle()
  if (error) throw error
  return data ? classSignupDelivery(student, data.class_id, roles, { preview, retryFailed: !preview }) : null
}

export async function courseSignupReadiness(classId: string, student: string, roles: InviteRole[]) {
  return delivery(classId, student, roles, true)
}

export async function sendCourseSignup(classId: string, student: string, roles: InviteRole[]) {
  return delivery(classId, student, roles, false)
}
