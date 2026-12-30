import { z } from 'zod'
export const identity = z.strictObject({
  institution: z.enum(['평가원', '교육청']),
  examYear: z.number().int().min(1990).max(2100),
  examMonth: z.number().int().min(1).max(12),
  academicYear: z.number().int().min(1990).max(2101),
  examType: z.enum(['수능', '모의평가', '학력평가']),
  grade: z.union([z.literal(1), z.literal(2), z.literal(3)]),
  subject: z.literal('영어'),
  form: z.enum(['단일형', '홀수형', '짝수형']),
}).refine(x => {
  if (x.examType === '학력평가') return x.institution === '교육청' && x.form === '단일형' && x.academicYear === x.examYear
  return x.institution === '평가원' && x.grade === 3 && x.academicYear === x.examYear + 1 &&
    (x.examType === '수능' ? x.form !== '단일형' : x.form === '단일형')
})
export type Identity = z.infer<typeof identity>
// Legacy flat EX2 columns are hints only when the nested object is absent.
// A conflicting declaration must never become a lookup by ID or by a guessed exam.
export function sourceIdentity(exam: Record<string, unknown>) {
  const external = exam.material_kind === 'textbook' || exam.source === 'EBS'
  const id = z.uuid().safeParse(exam.officialId)
  const nested = Object.hasOwn(exam, 'identity')
  const parsed = identity.safeParse(
    nested
      ? exam.identity
      : {
          institution: exam.source,
          examYear: exam.exam_year,
          examMonth: exam.exam_month,
          academicYear: exam.academic_year,
          examType: exam.exam_type,
          grade: exam.grade,
          subject: exam.subject,
          form: exam.form_type,
        },
  )
  const conflict =
    nested &&
    (!parsed.success ||
      !compatible(exam, parsed.data) ||
      (exam.form_type != null && exam.form_type !== parsed.data.form))
  const invalid =
    conflict ||
    (exam.officialId !== undefined && !id.success) ||
    (external && (nested || exam.officialId !== undefined))
  return {
    external,
    invalid,
    officialId: external || invalid ? undefined : id.data,
    identity: external || invalid ? undefined : parsed.data,
  }
}

export function compatible(e: Record<string, unknown>, x: Identity) {
  return [
    [e.source, e.source === '수능' ? x.examType : x.institution],
    [e.exam_year, x.examYear],
    [e.exam_month, x.examMonth],
    [e.grade, x.grade],
    [e.subject, x.subject],
    [e.academic_year, x.academicYear],
    [e.exam_type, x.examType],
  ].every(([a, b]) => a == null || a === b)
}

