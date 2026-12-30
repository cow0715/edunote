import { catalogFacts, fromWeeklyMock } from '@/lib/materials/exam-content'
import { loadWeeklyMockMaterial, MaterialReadError } from '@/lib/weekly-mock-material.server'
import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import { err, getAuth, getTeacherId, ok } from '@/lib/api'
import { createServiceClient } from '@/lib/supabase/service'
import { inspectWeeklyZip, weeklyBucket as bucket, weeklyPath } from '@/lib/materials/weekly-import.server'
import { ImportError } from '@/lib/weekly-mock-zip'
import { ZIP_LIMIT } from '@/lib/weekly-mock'

const table = 'weekly_mock_material'

// The course picker and EX2 preview expect a validated ZIP document.
const fields = 'id,course,title,paper_no,form,item_count,fingerprint'
const uuid = z.string().uuid()
const action = z.discriminatedUnion('op', [
  z.object({
    op: z.literal('upload'),
    filename: z.string().min(1).max(255).default('EX2.zip'),
    size: z.number().int().positive().max(ZIP_LIMIT),
  }),
  z.object({
    op: z.literal('pause'),
    keys: z.array(uuid).min(1).max(500),
    course: z.string().trim().max(80),
  }),
  z.object({ op: z.literal('dismiss'), keys: z.array(uuid).min(1).max(500) }),
  z.object({ op: z.literal('preview'), key: uuid }),
  z.object({
    op: z.literal('confirm'),
    key: uuid,
    course: z.string().trim().min(1).max(80),
    sha256: z.string().length(64),
    approved: z.literal(true),
  }),
])
const stages = ['upload', 'inspect', 'review', 'confirm', 'blocked']
const expiry = (days = 14) => new Date(Date.now() + days * 86400000).toISOString()

async function owner() {
  const { supabase, user } = await getAuth()
  return user && getTeacherId(supabase, user.id)
}

export async function GET(req: Request) {
  const teacher = await owner()
  if (!teacher) return err('승인된 강사만 이용할 수 있습니다.', 403)
  const db = createServiceClient()
  const params = new URL(req.url).searchParams
  const id = params.get('id')
  if (params.has('figures')) {
    // Load artwork once per open review, never in list responses or stored previews.
    const key = params.get('work')
    const digest = params.get('sha256')
    let assets: ReadonlyMap<string, Uint8Array> | undefined
    try {
      if (id && !key && uuid.safeParse(id).success) {
        const material = await loadWeeklyMockMaterial(teacher, id)
        assets = (await material.readExamContent()).review?.assets
      } else if (!id && key && uuid.safeParse(key).success && digest && /^[a-f0-9]{64}$/.test(digest)) {
        const work = await db.from('weekly_mock_work').select('id')
          .eq('teacher_id', teacher).eq('id', key).in('stage', ['review', 'blocked', 'confirm'])
          .gt('expires_at', new Date().toISOString()).maybeSingle()
        if (work.error) return err('검토 상태 확인 실패', 503)
        if (!work.data) return err('검토 중인 자료를 찾지 못했습니다.', 404)
        const file = await db.storage.from(bucket).download(weeklyPath(teacher, key))
        if (file.error || !file.data) return err('원본을 불러올 수 없습니다.', 503)
        if (file.data.size > ZIP_LIMIT) return err('파일 크기를 확인해 주세요.', 422)
        const { archive } = inspectWeeklyZip(new Uint8Array(await file.data.arrayBuffer()))
        if (archive.sha256 !== digest) return err('원본이 변경됐습니다. 다시 검토해 주세요.', 409)
        assets = archive.figures
      } else return err('자료 번호를 확인해 주세요.')
    } catch (e) {
      if (e instanceof MaterialReadError) return err(e.message, e.status)
      if (e instanceof ImportError) return err(e.message, 422)
      return err('그림을 불러오지 못했습니다.', 503)
    }
    if (!assets || [...assets.values()].reduce((sum, file) => sum + file.length, 0) > 3_000_000)
      return err('그림 용량이 큽니다. 원본에서 확인해 주세요.', 422)
    const figures = Object.fromEntries([...assets].map(([name, file]) => [name, Buffer.from(file).toString('base64')]))
    return ok({ figures }, { headers: { 'Cache-Control': 'private, no-store' } })
  }
  if (id) {
    if (!uuid.safeParse(id).success) return err('자료 번호를 확인해 주세요.')
    const result = await db
      .from(table)
      .select('preview')
      .eq('source_format', 'ex2')
      .eq('teacher_id', teacher)
      .eq('id', id)
      .maybeSingle()
    if (result.error) return err('자료 조회 실패. 다시 시도해 주세요.', 503)
    if (!result.data) return err('자료를 찾지 못했습니다.', 404)
    return ok(result.data)
  }
  const result = await db
    .from(table)
    .select(fields)
    .eq('source_format', 'ex2')
    .eq('teacher_id', teacher)
    .order('approved_at', { ascending: false })
  if (result.error) return err('자료 목록을 불러오지 못했습니다. 자료함 DB 설정을 확인해 주세요.', 503)
  const work = await db
    .from('weekly_mock_work')
    .select('id,filename,course,stage,updated_at,expires_at')
    .eq('teacher_id', teacher)
    .in('stage', stages)
    .gt('expires_at', new Date().toISOString())
    .order('updated_at', { ascending: false })
  return ok({ materials: result.data, unfinished: work.error ? null : work.data })
}

export async function POST(req: Request) {
  const teacher = await owner()
  if (!teacher) return err('승인된 강사만 이용할 수 있습니다.', 403)
  const parsed = action.safeParse(await req.json().catch(() => null))
  if (!parsed.success) return err('파일 크기, 과정·시즌과 승인 여부를 확인해 주세요.')
  const input = parsed.data
  const db = createServiceClient()
  const storage = db.storage.from(bucket)
  const now = new Date().toISOString()
  function update(keys: string[], changes: Record<string, string | number>) {
    return db
      .from('weekly_mock_work')
      .update({ updated_at: now, expires_at: expiry(), ...changes })
      .eq('teacher_id', teacher)
      .in('id', keys)
      .in('stage', stages)
      .gt('expires_at', now)
      .select('id,filename,origin')
  }
  if (input.op === 'pause' || input.op === 'dismiss') {
    const result = await update(
      input.keys,
      input.op === 'pause' ? { course: input.course } : { stage: 'closed', expires_at: expiry(1) },
    )
    if (result.error) return err('작업 목록 저장에 실패했습니다.', 503)
    if (input.op === 'pause' && result.data?.length !== new Set(input.keys).size)
      return err('만료되거나 완료된 작업이 있습니다. 목록을 다시 확인해 주세요.', 409)
    return ok({ updated: result.data?.length })
  }
  const key = input.op === 'upload' ? randomUUID() : input.key
  const path = weeklyPath(teacher, key)
  if (input.op === 'upload') {
    const work = await db
      .from('weekly_mock_work')
      .insert({ id: key, teacher_id: teacher, filename: input.filename, origin: 'manual_upload' })
    if (work.error) return err('작업 이력을 만들지 못했습니다. 자료함 DB 설정을 확인해 주세요.', 503)
    const { data, error } = await storage.createSignedUploadUrl(path, { upsert: false })
    if (error) return err('비공개 ZIP 저장소를 확인해 주세요.', 503)
    return ok({ key, path, token: data.token })
  }
  const start = await update(
    [key],
    input.op === 'preview' ? { stage: 'inspect' } : { stage: 'confirm', course: input.course },
  )
  if (start.error) return err('작업 이력 확인 실패. 다시 시도해 주세요.', 503)
  if (!start.data?.length) {
    const saved = await db
      .from(table)
      .select('id,course,title,paper_no,form,item_count,fingerprint,source_hash,content_hash,preview')
      .eq('teacher_id', teacher)
      .eq('source_format', 'ex2')
      .eq('source_path', path)
      .maybeSingle()
    if (saved.error) return err('저장 결과를 확인하지 못했습니다.', 503)
    if (!saved.data) return err('만료되거나 종료된 작업입니다. ZIP을 다시 선택해 주세요.', 410)
    const { source_hash, content_hash, preview, ...material } = saved.data
    if (input.op === 'preview')
      return ok({ preview, sha256: source_hash, contentHash: content_hash, existing: material.id })
    if (input.sha256 !== source_hash) return err('검토한 파일이 변경되었습니다.', 409)
    return ok({ material, duplicate: true })
  }
  const close = () => update([key], { stage: 'closed', expires_at: expiry(1) })
  const file = await storage.download(path)
  if (file.error)
    return err('원본을 불러오지 못했습니다. 전송이 끝나지 않았다면 ZIP을 다시 선택해 주세요.', 503)
  if (file.data.size > ZIP_LIMIT) return err('32MB 이하 파일만 지원합니다.')
  try {
    // Never accept question content or storage paths supplied by the browser.
    const { archive } = inspectWeeklyZip(new Uint8Array(await file.data.arrayBuffer()))
    const { data, preview, release, sha256, contentHash, documentBytes } = archive
    const conflict =
      '문항은 같지만 원본 구성이나 조판이 달라졌습니다. 기존 자료는 유지됩니다. 도표·해설·제작 정보를 대조해 주세요.'
    if (input.op === 'preview') {
      const existing = await db
        .from(table)
        .select('id,source_path,source_hash,content_hash,course')
        .eq('teacher_id', teacher)
        .eq('source_format', 'ex2')
        .eq('fingerprint', preview.fingerprint)
        .maybeSingle()
      if (existing.error) return err('중복 확인 실패. 다시 시도해 주세요.', 503)
      if (
        existing.data &&
        existing.data.source_hash !== sha256 &&
        existing.data.content_hash !== contentHash
      ) {
        await update([key], { stage: 'blocked' })
        return ok({ preview, sha256, conflict, compareId: existing.data.id })
      }
      if (existing.data) await close()
      else {
        const reviewed = await update([key], {
          stage: 'review',
          preview_kind: preview.kind ?? 'half_mock',
          preview_no: preview.number,
          preview_form: preview.form,
        })
        if (reviewed.error || !reviewed.data?.length) return err('검토 결과를 저장하지 못했습니다.', 503)
      }
      return ok({ preview, sha256, contentHash, existing: existing.data?.id ?? null })
    }
    if (sha256 !== input.sha256) return err('검토한 파일이 변경되었습니다. 다시 확인해 주세요.', 409)
    const result = await db
      .from(table)
      .insert({
        teacher_id: teacher,
        course: input.course,
        title: preview.title,
        paper_no: preview.number,
        form: preview.form,
        item_count: preview.items.length,
        external_id: preview.externalId,
        fingerprint: preview.fingerprint,
        source_path: path,
        source_hash: sha256,
        content_hash: contentHash,
        document_bytes: documentBytes,
        catalog: {
          ...catalogFacts(fromWeeklyMock(archive)),
          filename: start.data[0].filename,
          origin: start.data[0].origin,
          bytes: file.data.size,
        },
        document: data,
        manifest: release,
        preview,
      })
      .select(fields)
      .single()
    if (result.error?.code === '23505') {
      const saved = await db
        .from(table)
        .select('id,course,title,paper_no,form,item_count,fingerprint,source_hash,content_hash')
        .eq('teacher_id', teacher)
        .eq('source_format', 'ex2')
        .eq('fingerprint', preview.fingerprint)
        .maybeSingle()
      if (saved.error) return err('중복 확인 실패. 목록을 확인해 주세요.', 503)
      if (saved.data) {
        const { content_hash, source_hash, ...material } = saved.data
        if (source_hash !== sha256 && content_hash !== contentHash) return err(conflict, 409)
        await close()
        return ok({ material, duplicate: true })
      }
      await update([key], { stage: 'blocked' })
      return err('같은 과정·회차·형 또는 자료 ID가 이미 있습니다. 기존 자료는 변경되지 않았습니다.', 409)
    }
    if (result.error) return err('저장 결과를 확인하지 못했습니다. 목록 확인 후 다시 시도해 주세요.', 503)
    return ok({ material: result.data })
  } catch (error) {
    if (error instanceof ImportError) {
      await update([key], { stage: 'blocked' })
      return err(error.message, 422)
    }
    return err('일시적인 오류가 발생했습니다. 다시 시도해 주세요.', 503)
  }
}

