import 'server-only'
import { fromWeeklyMock } from './materials/exam-content'
import { createServiceClient } from '@/lib/supabase/service'
import { ImportError, parseWeeklyMock } from './weekly-mock-zip'
import { ZIP_LIMIT } from './weekly-mock'
import { z } from 'zod'

export class MaterialReadError extends Error {
  constructor(
    readonly status: 404 | 422 | 503,
    message: string,
  ) {
    super(message)
  }
}

// The caller supplies the authenticated teacher UUID, never a request-body owner.
export async function loadWeeklyMockMaterial(teacherId: string, materialId: string) {
  const missing = () => new MaterialReadError(404, '자료를 찾지 못했습니다.')
  if (!z.string().uuid().safeParse(teacherId).success || !z.string().uuid().safeParse(materialId).success)
    throw missing()
  const db = createServiceClient()
  const { data, error } = await db
    .from('weekly_mock_material')
    .select('document,document_bytes,source_path,source_hash,source_format')
    .eq('teacher_id', teacherId)
    .eq('id', materialId)
    .maybeSingle()
  if (error) throw new MaterialReadError(503, '자료 조회에 실패했습니다. 다시 시도해 주세요.')
  if (!data) throw missing()
  const { document, document_bytes: documentBytes, source_path: path, source_hash: hash } = data
  if (!Number.isSafeInteger(documentBytes) || documentBytes < 1 || !document)
    throw new MaterialReadError(422, '자료의 원문 정보를 확인해 주세요.')
  if (data.source_format !== 'ex2') throw missing()
  async function loadArchive() {
    const [owner, file, ...rest] = path.split('/')
    if (
      owner !== teacherId ||
      rest.length ||
      !file?.endsWith('.zip') ||
      !z.string().uuid().safeParse(file.slice(0, -4)).success
    )
      throw missing()
    const result = await db.storage.from('weekly-mock-ex2').download(path)
    if (result.error || !result.data)
      throw new MaterialReadError(503, '원본 도표를 불러오지 못했습니다. 다시 시도해 주세요.')
    if (result.data.size > ZIP_LIMIT) throw new MaterialReadError(422, '원본 크기를 확인해 주세요.')
    try {
      const archive = parseWeeklyMock(new Uint8Array(await result.data.arrayBuffer()))
      if (archive.sha256 !== hash) throw new ImportError('승인된 ZIP과 현재 파일이 다릅니다.')
      return archive
    } catch (e) {
      if (e instanceof ImportError) throw new MaterialReadError(422, e.message)
      throw e
    }
  }
  let pending: ReturnType<typeof loadArchive> | undefined
  function original() {
    return (pending ??= loadArchive())
  }
  return {
    sourceFormat: 'ex2' as const,
    readArchive: original,
    document: document as unknown,
    documentBytes: documentBytes as number,
    // PostgreSQL jsonb changes key order. The existing course digest hashes JSON.stringify.
    async readExamContent() {
      return fromWeeklyMock(await original(), materialId)
    },
    async readOriginalDocument(): Promise<unknown> {
      return (await original()).data
    },
    async readFigure(relativePath: string) {
      const bytes = (await original()).figures.get(relativePath)
      if (!bytes) throw new MaterialReadError(422, '참조한 도표를 찾지 못했습니다.')
      return new Blob([new Uint8Array(bytes)], { type: 'image/svg+xml' })
    },
  }
}
