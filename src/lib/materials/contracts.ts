export type Ref =
  | { kind: 'teacher_mock'; id: string; versionId: string }
  | { kind: 'official_exam'; id: string; versionId: string }

export type MaterialSummary = {
  teacherMock?: {
    format?: 'ex2' | 'pdf'
    mockKind?: 'half_mock' | 'full_mock'
    course: string
    paperNo: number
    form: string
    total: number | null
  }
  ref: Ref
  title: string
  origin: 'manual_upload' | 'drive' | 'unknown'
  updatedAt: string
  review: 'pending' | 'partial' | 'approved'
  work: 'idle' | 'queued' | 'running' | 'failed' | 'succeeded'
  capabilities: { requestBank: boolean; assignCourse: boolean; mobileReview: boolean }
  counts: { expected: number | null; confirmed: number | null; banked: number | null }
  blockers: string[]
}

export type ListInput = {
  teacherId: string
  q?: string
  limit: number
  after?: { updatedAt: string; kind: Ref['kind']; id: string }
}
export type ListResult = { items: MaterialSummary[]; hasMore: boolean }
export type FileRole = 'package' | 'paper' | 'answer_key' | 'explanation' | 'audio'
export type FileInfo = { role: FileRole; filename: string; bytes: number | null; sha256: string }
export type MaterialDetail = { summary: MaterialSummary; files: FileInfo[] }

export type CatalogPage = {
  items: MaterialSummary[]
  nextCursor: string | null
  unavailableKinds: Ref['kind'][]
}
export type CatalogProvider = {
  kind: Ref['kind']
  list: (input: ListInput) => Promise<ListResult>
  detail: (teacherId: string, id: string, versionId: string) => Promise<MaterialDetail | null>
}
