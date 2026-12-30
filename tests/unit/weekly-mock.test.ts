import { GET as catalog } from '@/app/api/materials/route'
import { GET as detail } from '@/app/api/materials/[kind]/[id]/route'
import { fromWeeklyMock } from '@/lib/materials/exam-content'
import { pending, processBatch, type BatchAdapter } from '@/lib/weekly-mock-batch'
import { it, expect, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { zipSync, strToU8 } from 'fflate'
import { PGlite } from '@electric-sql/pglite'
import { parseWeeklyMock } from '@/lib/weekly-mock-zip'
import { loadWeeklyMockMaterial } from '@/lib/weekly-mock-material.server'
vi.mock('server-only', () => ({}))
import { POST, GET } from '@/app/api/weekly-mocks/route'

const mocks = vi.hoisted(() => ({ teacher: '11111111-1111-4111-8111-111111111111', client: vi.fn() }))
vi.mock('@/lib/api', () => ({
  getAuth: async () => ({ user: { id: 'test' } }),
  getTeacherId: async () => mocks.teacher,
  err: (error: string, status = 400) => Response.json({ error }, { status }),
  ok: (data: unknown) => Response.json(data),
}))
vi.mock('@/lib/supabase/service', () => ({ createServiceClient: mocks.client }))

function sample() {
  const item = {
    seat: 1,
    question_number: 21,
    source_key: 'demo',
    source_exam_key: 'demo',
    source_group_key: null,
    question_type: 'reading',
    question_text: 'Question',
    passage: 'Sample',
    choices: ['a', 'b', 'c', 'd', 'e'],
    answer: '1',
    points: 3,
    layout: [{ t: 'stem', no: '1.', html: '[3점]' }],
    render: {},
    explanation: {
      unit: '1',
      answer: ['①'],
      text: 'Note',
      translation: {},
      vocabulary: [],
      eye: null,
      solution: null,
      reading_order: [
        { id: 's', type: 'stem', questions: [1] },
        { id: 'a', type: 'answer', questions: [1], items: [{ question: 1, answer: '①' }] },
      ],
    },
  }
  return {
    format: 'chu-typeset-export',
    version: 1,
    generated_at: 'today',
    material: {
      kind: 'half_mock',
      name: 'demo',
      title: 'Test',
      set: 1,
      form: 'A',
      pdf: 'paper.pdf',
      commentary: {
        pdf: 'key.pdf',
        answer_table: [{ columns: ['번호', '수능 번호', '정답'], rows: [['1', '21', '①']] }],
      },
    },
    items: [item],
    exams: [{ source_exam_key: 'demo' }],
    warnings: [],
    style: { text_styles: { a: {} } },
  }
}
function fullSample() {
  const data = sample()
  data.material.kind = 'full_mock'
  data.items = Array.from({ length: 45 }, (_, i) => {
    const seat = i + 1
    const q = structuredClone(data.items[0])
    Object.assign(q, { seat, question_number: seat, source_key: String(seat), points: i < 10 ? 3 : 2 })
    if (seat <= 17) {
      q.passage = ''
      q.question_type = 'listening'
    }
    q.layout = [{ t: 'stem', no: seat + '.', html: i < 10 ? '[3점]' : '' }]
    q.explanation.unit = String(seat)
    for (const block of q.explanation.reading_order) {
      block.questions = [seat]
      if (block.items) block.items[0].question = seat
    }
    return q
  })
  data.material.commentary.answer_table[0].rows = data.items.map((q) => [
    String(q.seat),
    String(q.seat),
    '①',
  ])
  return data
}
it(
  'round trips a synthetic full paper and allows half and full in the same slot',
  async () => roundTrip(makeZip(fullSample()), 45),
  60000,
)
it('preserves unlabelled full papers, flags uncertain points and rejects missing seats', () => {
  const data = fullSample()
  Object.assign(data.material, { form: null })
  const archive = parseWeeklyMock(makeZip(data))
  expect(fromWeeklyMock(archive)).toMatchObject({ kind: 'full_mock', form: null })
  expect(archive.preview.warnings.join(' ')).not.toContain('지문이 비어')
  for (const q of data.items.slice(6, 10)) {
    q.points = 2
    q.layout[0].html = ''
  }
  const mismatch = parseWeeklyMock(makeZip(data))
  expect(mismatch.preview.total).toBe(96)
  expect(fromWeeklyMock(mismatch).issues.map((i) => i.code)).toContain('total')
  data.items.pop()
  expect(() => parseWeeklyMock(makeZip(data))).toThrow(/45/)
})
it('checks the full release identity against the original material', () => {
  const data = fullSample()
  expect(parseWeeklyMock(makeZip(data, true, 'demo-S1-full-01-A')).preview.kind).toBe('full_mock')
  expect(() => parseWeeklyMock(makeZip(data, true))).toThrow(/자료 ID/)
})
function makeZip(data = sample(), withRelease = false, materialId = 'demo-S1-half-01-A') {
  const b = strToU8(JSON.stringify(data))
  const release = {
    material_id: materialId,
    revision: 1,
    contract_version: '1.0.0-rc.1',
    expected_count: data.items.length,
    expected_answers: data.items.map((q) => q.answer),
    exam_file: 'paper.pdf',
    commentary_file: 'key.pdf',
    files_sha256: { 'data.json': createHash('sha256').update(b).digest('hex') },
  }
  return zipSync({
    'edunote/data.json': b,
    ...(withRelease ? { 'edunote/release.json': strToU8(JSON.stringify(release)) } : {}),
  })
}
it('keeps printed seat separate from provenance and accepts a verified release', () => {
  const old = parseWeeklyMock(makeZip()).preview
  expect(old.items[0]).toMatchObject({ seat: 1, original: 21 })
  expect(old.warnings).toEqual([expect.stringContaining('이전 EX2'), expect.stringContaining('12문항')])
  expect(parseWeeklyMock(makeZip(sample(), true)).preview).toMatchObject({
    warnings: [expect.stringContaining('12문항')],
    total: 3,
    fingerprint: old.fingerprint,
  })
})
it('rejects wrong keys, wrong displayed scores, missing seats and non-EX2 archives', () => {
  for (const patch of [{ answer: '2' }, { points: 2 }, { seat: 2 }, { choices: [] }]) {
    const d = sample()
    Object.assign(d.items[0], patch)
    expect(() => parseWeeklyMock(makeZip(d))).toThrow()
  }
  expect(() => parseWeeklyMock(zipSync({ '../x': new Uint8Array() }))).toThrow()
  expect(() => parseWeeklyMock(zipSync({ 'edunote/no.json': new Uint8Array() }))).toThrow(/data.json/)
  expect(() => parseWeeklyMock(new Uint8Array([5]))).toThrow()
  const bytes = makeZip()
  bytes[Buffer.from(bytes).indexOf(Buffer.from([80, 75, 1, 2])) + 16] ^= 1
  expect(() => parseWeeklyMock(bytes)).toThrow()
})

function diagram(label: string) {
  const doc = sample()
  Object.assign(doc.items[0], { layout: [...doc.items[0].layout, { t: 'figure', svg: 'images/map.svg' }] })
  return zipSync({
    'edunote/data.json': strToU8(JSON.stringify(doc)),
    ...(label ? { 'edunote/images/map.svg': strToU8('<svg>' + label + '</svg>') } : {}),
  })
}
it('distinguishes changed assets and typography from unchanged printed text', () => {
  const a = parseWeeklyMock(diagram('A')),
    b = parseWeeklyMock(diagram('B'))
  expect(a.preview.fingerprint).toBe(b.preview.fingerprint)
  expect(a.contentHash).not.toBe(b.contentHash)
  expect(() => parseWeeklyMock(diagram(''))).toThrow(/도표/)
  const d = sample()
  d.style.text_styles.a = { color: 'red' }
  expect(parseWeeklyMock(makeZip(d)).contentHash).not.toBe(parseWeeklyMock(makeZip()).contentHash)
  const packed = zipSync({ 'demo/edunote/data.json': strToU8(JSON.stringify(sample())) }, { level: 0 })
  expect(parseWeeklyMock(packed).contentHash).toBe(parseWeeklyMock(makeZip()).contentHash)
})

// Real route + local PostgreSQL. Only the auth, storage and REST transport are substituted.
async function roundTrip(bytes: Uint8Array, count: number, legacy = false) {
  const { db, owner } = await setupLibrary()
  try {
    async function reserve(id: string) {
      await db.query("insert into weekly_mock_work(id,teacher_id,filename) values($1,$2,'test.zip')", [
        id,
        owner,
      ])
      return id
    }
    let storageBytes = bytes
    const download = vi.fn(async () => ({ data: new Blob([new Uint8Array(storageBytes)]) }))
    mocks.client.mockReturnValue({
      storage: { from: () => ({ download }) },
      from: (table: string) => {
        if (table === 'weekly_mock_work') {
          const vals: unknown[] = [],
            conditions: string[] = []
          let set = ''
          const work = {
            update(fields: Record<string, string>) {
              set = Object.entries(fields)
                .map(([k, v]) => k + '=$' + vals.push(v))
                .join(',')
              return work
            },
            in(col: string, values: string[]) {
              conditions.push(col + ' in (' + values.map((v) => '$' + vals.push(v)).join(',') + ')')
              return work
            },
            eq(col: string, value: string) {
              conditions.push(col + '=$' + vals.push(value))
              return work
            },
            gt(col: string, value: string) {
              conditions.push(col + '>$' + vals.push(value))
              return work
            },
            async maybeSingle() {
              const sql = 'select id from weekly_mock_work where ' + conditions.join(' and ')
              return { data: (await db.query(sql, vals)).rows[0] ?? null }
            },
            select() {
              return set ? applyUpdate() : work
            },
          }
          async function applyUpdate() {
            const sql = 'update weekly_mock_work set ' + set + ' where ' + conditions.join(' and ') +
              ' returning id,filename,origin'
            return { data: (await db.query(sql, vals)).rows }
          }
          return work
        }
        expect(table).toBe('weekly_mock_material')
        const where: string[] = [],
          args: unknown[] = []
        let insert = ''
        async function run() {
          const sql = insert || 'select * from weekly_mock_material where ' + where.join(' and ')
          try {
            return { data: (await db.query(sql, args)).rows[0] ?? null }
          } catch (e) {
            if ((e as { code?: string }).code === '23505') return { error: { code: '23505' } }
            throw e
          }
        }
        const builder = {
          insert(values: Record<string, unknown>) {
            const names = Object.keys(values)
            args.push(...Object.values(values))
            insert =
              'insert into weekly_mock_material (' +
              names.join(',') +
              ') values (' +
              names.map((_, i) => '$' + (i + 1)).join(',') +
              ') returning *'
            return builder
          },
          order: () => builder,
          ilike: (col: string, pattern: string) => {
            where.push(col + ' ilike $' + args.push(pattern))
            return builder
          },
          async limit(n: number) {
            return {
              data: (
                await db.query(
                  'select * from weekly_mock_material where ' +
                    where.join(' and ') +
                    ' order by approved_at desc,id limit ' +
                    n,
                  args,
                )
              ).rows,
            }
          },
          select: () => builder,

          eq: (col: string, value: string) => {
            where.push(col + '=$' + args.push(value))
            return builder
          },
          single: run,
          maybeSingle: run,
        }
        return builder
      },
    })
    const key = await reserve(crypto.randomUUID())
    const call = (body: object) =>
      POST(
        new Request('http://localhost/api/weekly-mocks', {
          method: 'POST',
          body: JSON.stringify({ key, ...body }),
        }),
      )
    const preview = await (await call({ op: 'preview' })).json()
    expect(preview.preview.items).toHaveLength(count)
    const hasArt = preview.preview.items.some((q: { figures?: string[] }) => q.figures?.length)
    const artwork = (sha: string) => GET(new Request(
      'http://localhost/api/weekly-mocks?figures=1&work=' + key + '&sha256=' + sha,
    ))
    if (hasArt) {
      expect((await artwork('0'.repeat(64))).status).toBe(409)
      expect((await artwork(preview.sha256)).status).toBe(200)
      mocks.teacher = crypto.randomUUID()
      expect((await artwork(preview.sha256)).status).toBe(404)
      mocks.teacher = owner
    }
    if (legacy) {
      expect(preview.preview).toMatchObject({ total: 28, units: 10, number: 1, form: 'A' })
      expect(preview.preview.items.slice(-3).map((x: { unit: string }) => x.unit)).toEqual([
        '10-12',
        '10-12',
        '10-12',
      ])
    }
    expect((await call({ op: 'pause', keys: [key], course: 'season' })).status).toBe(200)
    expect(
      (
        await db.query(
          'select stage,course,preview_kind,preview_no,preview_form from weekly_mock_work where teacher_id=$1',
          [owner],
        )
      ).rows,
    ).toEqual([
      {
        stage: 'review',
        course: 'season',
        preview_kind: count === 45 ? 'full_mock' : 'half_mock',
        preview_no: preview.preview.number,
        preview_form: preview.preview.form,
      },
    ])
    const body = { op: 'confirm', sha256: preview.sha256, course: '2027 S1', approved: true }
    expect((await call({ ...body, approved: false })).status).toBe(400)
    expect((await call({ ...body, sha256: '0'.repeat(64) })).status).toBe(409)
    expect((await db.query('select id from weekly_mock_material')).rows).toHaveLength(0)
    const saved = await (await call(body)).json()
    expect(saved.material.item_count).toBe(count)
    expect((await (await call(body)).json()).duplicate).toBe(true)
    const rows = await db.query('select document from weekly_mock_material')
    expect(rows.rows).toEqual([{ document: parseWeeklyMock(bytes).data }])
    const url = 'http://localhost/api/weekly-mocks?id=' + saved.material.id
    expect((await (await GET(new Request(url))).json()).preview).toEqual(preview.preview)
    if (hasArt) {
      expect((await artwork(preview.sha256)).status).toBe(404)
      const result = await (await GET(new Request(url + '&figures=1'))).json()
      const expected = parseWeeklyMock(bytes).figures
      expect(Object.keys(result.figures)).toHaveLength(expected.size)
      for (const [path, svg] of expected) expect(result.figures[path]).toBe(Buffer.from(svg).toString('base64'))
    }
    const page = await (await catalog(new Request('http://localhost/api/materials?limit=1'))).json()
    const ref = { kind: 'teacher_mock', id: saved.material.id, versionId: saved.material.id }
    expect(page.items).toHaveLength(1)
    expect(page.items[0]).toMatchObject({
      ref,
      review: 'approved',
      counts: { expected: count, confirmed: 0 },
      capabilities: { assignCourse: false },
    })
    const open = (version = ref.id) =>
      detail(
        new Request('http://localhost/api/materials/teacher_mock/' + ref.id + '?versionId=' + version),
        {
          params: Promise.resolve(ref),
        },
      )
    const info = await (await open()).json()

    expect(info.files).toEqual([
      {
        filename: 'test.zip',
        role: 'package',
        sha256: preview.sha256,
        bytes: bytes.length,
      },
    ])
    expect(JSON.stringify([page, info])).not.toMatch(
      /"answer"|"document"|"source_path"|"explanation"|"preview"|"teacher_id"/,
    )
    expect((await open(crypto.randomUUID())).status).toBe(404)
    download.mockClear()
    const material = await loadWeeklyMockMaterial(owner, saved.material.id)
    expect(material.document).toEqual(parseWeeklyMock(bytes).data)
    expect(material.documentBytes).toBe(parseWeeklyMock(bytes).documentBytes)
    expect(download).not.toHaveBeenCalled()
    expect(JSON.stringify(await material.readOriginalDocument())).toBe(
      JSON.stringify(parseWeeklyMock(bytes).data),
    )
    expect(download).toHaveBeenCalledOnce()
    const model = await material.readExamContent()
    expect(model.schemaVersion).toBe(1)
    expect(download).toHaveBeenCalledOnce()
    if (count === 45) {
      expect(model.kind).toBe('full_mock')
      expect(page.items[0].teacherMock).toMatchObject({ mockKind: 'full_mock', total: 100 })
      expect(model.issues.map((i) => i.code)).toContain('full_profile')
      storageBytes = makeZip(sample())
      const otherKey = await reserve(crypto.randomUUID())
      const half = await (await call({ op: 'preview', key: otherKey })).json()
      expect((await call({ ...body, key: otherKey, sha256: half.sha256 })).status).toBe(200)
      expect((await db.query('select id from weekly_mock_material')).rows).toHaveLength(2)
    }
    expect(model.source.materialId).toBe(ref.id)
    expect(model.questions.map((q) => [q.seat, q.answer.value, q.points.value])).toEqual(
      preview.preview.items.map((q: { seat: number; answer: number; points: number }) => [
        q.seat,
        q.answer,
        q.points,
      ]),
    )
    if (legacy) {
      expect(model.questions[0]).toMatchObject({
        seat: 1,
        origin: { number: 21 },
        answer: { status: 'candidate' },
      })
      expect(model.questions.slice(-3).map((q) => q.explanationUnit)).toEqual(['10-12', '10-12', '10-12'])
      expect(Object.keys(model.review!.text_styles)).toHaveLength(88)
      expect(model.review!.items.every((q) => q.explanation.reading_order.length > 0)).toBe(true)
      expect(page.items[0].teacherMock.total).toBe(28)
      expect(Object.keys(parseWeeklyMock(bytes).data.style.text_styles)).toHaveLength(88)
      // Real ZIP plus synthetic sibling releases, including a lost response after commit.
      const archives = new Map<string, Uint8Array>([[key, bytes]])
      for (const number of [2, 3]) {
        const next = sample()
        next.material.set = number
        archives.set(await reserve(crypto.randomUUID()), makeZip(next))
      }
      const keys = [...archives.keys()]
      const saves: string[] = []
      const adapter: BatchAdapter<string> = {
        stage: async (k) => k,
        async inspect(k) {
          storageBytes = archives.get(k)!
          const response = await call({ op: 'preview', key: k })
          expect(response.ok).toBe(true)
          return response.json()
        },
        async confirm(approval) {
          saves.push(approval.key)
          storageBytes = archives.get(approval.key)!
          const response = await call({ op: 'confirm', ...approval })
          expect(response.ok).toBe(true)
          if (saves.length === 1) throw new Error('lost receipt')
          return response.json()
        },
      }
      const inspected = await processBatch(
        keys.map((k) => pending(k)),
        adapter,
        'inspect',
      )
      expect(inspected.map((x) => x.phase)).toEqual(['duplicate', 'review', 'review'])
      const batch = await processBatch(
        inspected.map((r) => ({ ...r, approved: true })),
        adapter,
        'register',
        { course: '2027 S1' },
      )
      expect(batch.map((x) => x.phase)).toEqual(['duplicate', 'failed', 'saved'])
      const recovered = await processBatch(batch, adapter, 'retryRegistration')
      expect(recovered.map((x) => x.phase)).toEqual(['duplicate', 'duplicate', 'saved'])
      expect(saves).toEqual([keys[1], keys[2], keys[1]])
      expect((await db.query('select paper_no from weekly_mock_material order by paper_no')).rows).toEqual([
        { paper_no: 1 },
        { paper_no: 2 },
        { paper_no: 3 },
      ])
    } else if (model.review?.assets.has('images/map.svg')) {
      expect(await (await material.readFigure('images/map.svg')).text()).toBe('<svg>A</svg>')
      await expect(material.readFigure('../data.json')).rejects.toMatchObject({ status: 422 })
      expect(download).toHaveBeenCalledOnce()
      storageBytes = diagram('B')
      const stale = await loadWeeklyMockMaterial(owner, saved.material.id)
      await expect(stale.readFigure('images/map.svg')).rejects.toMatchObject({ status: 422 })
      const changed = await (await call({ op: 'preview', key: await reserve(crypto.randomUUID()) })).json()
      expect(changed.conflict).toMatch(/조판/)
      expect(changed.compareId).toBe(saved.material.id)
      expect(
        (await call({ ...body, key: await reserve(crypto.randomUUID()), sha256: changed.sha256 })).status,
      ).toBe(409)
      expect((await db.query('select source_hash from weekly_mock_material')).rows).toEqual([
        { source_hash: preview.sha256 },
      ])
    }
    if (count === 12) {
      const expired = await reserve(crypto.randomUUID())
      const active = await reserve(crypto.randomUUID())
      await db.query("update weekly_mock_work set expires_at=now()-interval '1 day' where id=$1", [expired])
      const claims = await db.query('select * from claim_expired_weekly_mocks()')
      expect(claims.rows).toEqual([{ id: expired, teacher_id: owner }])
      expect((await db.query('select * from claim_expired_weekly_mocks()')).rows).toEqual([])
      expect((await call({ ...body, key: expired })).status).toBe(410)
      // Even a late direct INSERT that bypasses the API check cannot approve a claimed object.
      await expect(
        db.query(
          `insert into weekly_mock_material
        (teacher_id,course,title,paper_no,form,item_count,fingerprint,source_hash,content_hash,document_bytes,source_path,document,preview)
        select teacher_id,course,title,99,form,item_count,'late',source_hash,content_hash,document_bytes,$1,document,preview
        from weekly_mock_material limit 1`,
          [owner + '/' + expired + '.zip'],
        ),
      ).rejects.toThrow(/expired or unavailable/)
      expect((await db.query('select id from weekly_mock_material where paper_no=99')).rows).toHaveLength(0)
      expect((await call({ op: 'pause', keys: [active], course: 'next' })).status).toBe(200)
      await db.query("update weekly_mock_work set expires_at=now()-interval '1 second' where id=$1", [
        expired,
      ])
      expect((await db.query('select * from claim_expired_weekly_mocks()')).rows).toEqual(claims.rows)
      mocks.teacher = '22222222-2222-4222-8222-222222222222'
      expect((await call({ op: 'preview', key: active })).status).toBe(410)
    }
    mocks.teacher = '22222222-2222-4222-8222-222222222222'
    expect((await open()).status).toBe(404)
    expect((await (await catalog(new Request('http://localhost/api/materials'))).json()).items).toEqual([])
    expect((await GET(new Request(url))).status).toBe(404)
    expect((await GET(new Request(url + '&figures=1'))).status).toBe(404)
    await expect(loadWeeklyMockMaterial(mocks.teacher, saved.material.id)).rejects.toMatchObject({
      status: 404,
    })
  } finally {
    mocks.teacher = owner
    await db.close()
  }
}
it(
  'round trips a verified manifest through teacher review and DB insert',
  async () => roundTrip(makeZip(sample(), true), 1),
  30000,
)
const real = process.env.EDUNOTE_TEST_HALF_EX2
if (real)
  it(
    'round trips Half 01 A legacy ZIP including all original EX2 fields',
    async () => roundTrip(readFileSync(real), 12, true),
    40000,
  )
it(
  'opens only approved SVG references and blocks conflicting revisions',
  async () => roundTrip(diagram('A'), 1),
  30000,
)
it('keeps evidence and layout separate from teacher approval', () => {
  const doc = sample()
  Object.assign(doc.items[0], { approved: true, verified: true, points: null })
  const m = fromWeeklyMock(parseWeeklyMock(makeZip(doc, true)))
  expect(m.questions[0].answer.status).toBe('verified')
  expect(m.questions[0].points.status).toBe('missing')
  expect(m.issues.map((i) => i.code)).toContain('item_count')
  expect(m.source).toMatchObject({ revision: 1, contractVersion: '1.0.0-rc.1' })
  const figure = fromWeeklyMock(parseWeeklyMock(diagram('A')))
  expect(figure.review?.assets.has('images/map.svg')).toBe(true)
})

async function setupLibrary() {
  const db = new PGlite()
  const owner = '11111111-1111-4111-8111-111111111111'
  await db.exec(
    'create role anon; create role authenticated; create role service_role; create table teacher(id uuid primary key); create schema storage; create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);',
  )
  await db.query('insert into teacher values ($1)', [owner])
  await db.exec('create table storage.objects(bucket_id text,name text)')
  await db.exec(readFileSync('supabase/migrations/20261228201000_weekly_mock_library.sql','utf8'))
  return {db,owner}
}

it('checks the 12-seat half paper before private storage and keeps approved ZIPs out of cleanup', async () => {
  const data = fullSample()
  data.material.kind = 'half_mock'
  data.items = data.items.slice(0, 12)
  for (const q of data.items) {
    q.question_type = 'reading'
    q.passage = 'Reading'
    q.points = q.seat <= 4 ? 3 : 2
    q.layout[0].html = q.points === 3 ? '[3점]' : ''
  }
  data.material.commentary.answer_table[0].rows = data.material.commentary.answer_table[0].rows.slice(0, 12)
  const bytes = makeZip(data)
  const archive = parseWeeklyMock(bytes)
  expect(archive.preview.total).toBe(28)
  expect(fromWeeklyMock(archive).issues.map(i => i.code)).not.toContain('item_count')
  expect(parseWeeklyMock(makeZip()).preview.warnings.join(' ')).toContain('12문항')
  await roundTrip(bytes, 12)
}, 60000)

it('rejects ZIP symlinks from the central directory before reading their contents', () => {
  const bytes = zipSync({ 'data.json': [strToU8('{}'), { os: 3, attrs: 0xa1ff0000 }] })
  expect(() => parseWeeklyMock(bytes)).toThrow(/지원하지 않는 ZIP 항목/)
})

it('rejects non-teachers before accessing private storage or metadata', async () => {
  const teacher = mocks.teacher
  try {
    mocks.teacher = ''
    const req = new Request('https://local/api/materials')
    expect((await catalog(req)).status).toBe(403)
    expect((await GET(req)).status).toBe(403)
    expect((await POST(req)).status).toBe(403)
  } finally {
    mocks.teacher = teacher
  }
})

it('recognizes EX2 response blanks without interpreting arbitrary markup or changing duplicate keys', () => {
  const data = fullSample()
  const q = data.items[12]
  const before = parseWeeklyMock(makeZip(data)).preview
  const response = { t: 'response', html: 'Man: <blank/>' }
  Object.assign(q, { layout: [...q.layout, response] })
  Object.assign(q.explanation, { extensions: { answer_only: true } })
  const preview = parseWeeklyMock(makeZip(data, true, 'demo-S1-full-01-A')).preview
  expect(preview.fingerprint).toBe(before.fingerprint)
  expect(preview.items[12]).toMatchObject({ response: 'Man', answerOnly: true })
  expect(preview.answersMatched).toBe(true)
  expect(preview.warnings.join()).not.toContain('새 문제 서식')
  response.html = '<script>oops</script>: <blank/>'
  const unknown = parseWeeklyMock(makeZip(data)).preview
  expect(unknown.items[12].response).toBeUndefined()
  expect(unknown.warnings.join()).toContain('새 문제 서식')
})

it('accepts a full answer table without a redundant source column only when all numbers match', () => {
  const data = fullSample()
  const table = data.material.commentary.answer_table[0]
  table.columns[1] = '유형'
  expect(parseWeeklyMock(makeZip(data)).preview.total).toBe(100)
  data.items[0].question_number = 21
  expect(() => parseWeeklyMock(makeZip(data))).toThrow(/정답표/)
  const half = sample()
  half.material.commentary.answer_table[0].columns[1] = '유형'
  expect(() => parseWeeklyMock(makeZip(half))).toThrow(/정답표/)
})

// Opt-in teacher exports stay outside the repository. Only the in-memory test database is used.
for (const [path, count] of [[process.env.EDUNOTE_TEST_HALF_R01, 12], [process.env.EDUNOTE_TEST_FULL_R02, 45]] as const) {
  if (path) it('round trips teacher EX2 release with ' + count + ' seats', async () => {
    const bytes = readFileSync(path)
    const { preview } = parseWeeklyMock(bytes)
    expect(preview).toMatchObject({ revision: count === 45 ? 2 : 1, total: count === 45 ? 100 : 28, answersMatched: true })
    expect(preview.items.filter(q => q.answerOnly)).toHaveLength(count === 45 ? 21 : 0)
    expect(preview.items.flatMap(q => q.figures ?? [])).toHaveLength(count === 45 ? 4 : 0)
    expect(preview.items.filter(q => q.response).map(q => q.seat)).toEqual(count === 45 ? [13, 14, 15] : [])
    expect(preview.warnings.join()).not.toContain('새 문제 서식')
    await roundTrip(bytes, count)
  }, 90000)
}
