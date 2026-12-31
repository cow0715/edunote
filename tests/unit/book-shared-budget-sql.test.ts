import { PGlite } from '@electric-sql/pglite'
import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

const migration = '20261215000200_book_shared_budget.sql'
type Item = { doc: string; job: string; token: string }

describe('new textbook bundles share one authorized total', () => {
  let db: PGlite
  let earlier: Awaited<ReturnType<typeof open>>
  beforeAll(async () => {
    db = new PGlite()
    await db.exec(`create role anon;create role authenticated;create role service_role;
      create table pdf_import_job(id uuid primary key,teacher_id uuid,kind text,target_id uuid,payload jsonb default '{}',result jsonb,status text,stage text,lease_token uuid,lease_expires_at timestamptz,attempt int default 0,error text,updated_at timestamptz default now(),created_at timestamptz default now());
      create table book_pdf_document(id uuid primary key,teacher_id uuid,exam_bank_id uuid,manifest jsonb,status text default 'processing',title text default 'fixture',source_sha256 text);
      create table book_pdf_unit(document_id uuid,unit_key text,version int default 1,verified_version int,verification jsonb,enrichment jsonb,primary key(document_id,unit_key));
      create table exam_bank(id uuid primary key,teacher_id uuid);
      create table pdf_import_checkpoint(job_id uuid,call_key text,value jsonb,created_at timestamptz default now(),primary key(job_id,call_key));
      grant all on pdf_import_job,book_pdf_document,book_pdf_unit,exam_bank,pdf_import_checkpoint to service_role;`)
    for (const name of [
      '20261021150000_book_pdf_batches.sql', '20261023113525_exam_bank_batch_imports.sql', '20261021000001_cost_management.sql',
      '20261029113902_book_pdf_cost_controls.sql', '20261030115616_book_import_bundles.sql', '20261030130000_book_batch_call_ceiling.sql',
      '20261101102036_book_unit_progress_and_request_guard.sql', '20261101111724_book_recovery_budget_authorization.sql',
      '20261101114827_book_haiku55_batch_pricing.sql', '20261101121520_book_source_pilot_review.sql',
      '20261215000100_openai_batch_cost.sql',
    ]) await db.exec(readFileSync('supabase/migrations/' + name, 'utf8'))
    earlier = await open(2)
    const sql = readFileSync('supabase/migrations/' + migration, 'utf8')
    await db.exec(sql)
    await db.exec(sql)
    await db.exec(readFileSync('supabase/migrations/20270101040000_flatten_pdf_limits.sql', 'utf8'))
  }, 120000)
  afterAll(async () => { await db?.close() })

  async function open(count: number) {
    const teacher = randomUUID(), token = randomUUID()
    const files = Array.from({ length: count }, (_, n) => ({ fileName: n + '.pdf' }))
    const id = (await db.query<{ id: string }>("select book_pdf_bundle_open($1,$2,$3,$4)->>'id' id",
      [teacher, randomUUID(), JSON.stringify(files), token])).rows[0].id
    return { teacher, token, id, count }
  }

  async function attach(bundle: Awaited<ReturnType<typeof open>>, options: { legacy?: boolean; existing?: boolean } = {}) {
    const items: Item[] = []
    for (let n = 0; n < bundle.count; n++) {
      const doc = randomUUID(), job = randomUUID(), token = randomUUID()
      await db.query('insert into book_pdf_document(id,teacher_id) values($1,$2)', [doc, bundle.teacher])
      // The web registration route first attaches a document without job_id.
      if (n === 0) await db.query('select book_pdf_bundle_attach($1,$2,$3,$4)', [bundle.id, bundle.token, n, doc])
      const payload = options.legacy ? {} : { bundleId: bundle.id, llmRoute: { provider: 'openai' } }
      if (options.existing) await db.query("insert into book_pdf_cost_control(document_id,limit_usd,stop_reason) values($1,3,'quality_failure_rate')", [doc])
      await db.query(`insert into pdf_import_job(id,teacher_id,target_id,kind,status,payload)
        values($1,$2,$3,'bank_book','queued',$4)`, [job, bundle.teacher, doc, JSON.stringify(payload)])
      await db.query('select book_pdf_bundle_attach($1,$2,$3,$4,$5)', [bundle.id, bundle.token, n, doc, job])
      await db.query("insert into book_pdf_unit(document_id,unit_key) values($1,'unit-1')", [doc])
      items.push({ doc, job, token })
    }
    await db.query('select book_pdf_bundle_seal($1,$2)', [bundle.id, bundle.token])
    for (const { job, token } of items) {
      await db.query("update pdf_import_job set status='running',lease_token=$2,lease_expires_at=now()+interval '1 hour' where id=$1", [job, token])
      const plan = { version: 'jugis-two-column-v1', snapshot_hash: 'a'.repeat(64), pdf_hash: 'b'.repeat(64),
        unit_count: 1, question_count: 1, pilot_keys: ['unit-1'], ambiguous_units: [] }
      await db.query('select book_pdf_profile_plan($1,$2,$3)', [job, token, JSON.stringify(plan)])
    }
    return items
  }

  async function summary({ job, token }: Item) {
    return (await db.query<{ v: Record<string, unknown> }>('select book_pdf_cost_summary($1,$2) v', [job, token])).rows[0].v
  }

  async function reserve({ job, token }: Item, input = 256, output = 1) {
    const requests = ['a', 'b'].map((letter) => ({ key: letter.repeat(64), semanticKey: letter.repeat(64), task: 'book.auditSource',
      model: 'claude-haiku-4-5', unitKey: 'unit-1', maxOutputTokens: output }))
    const batch = (await db.query<{ id: string }>('select id from book_pdf_batch_prepare($1,$2,$3)',
      [job, token, JSON.stringify(requests)])).rows[0].id
    const estimates = requests.map(({ key, unitKey, maxOutputTokens }) => ({ key, unitKey, maxOutputTokens, inputLimit: input }))
    return (await db.query<{ v: Record<string, unknown> }>('select book_pdf_cost_reserve($1,$2,$3,$4,$5) v',
      [job, token, batch, JSON.stringify(estimates), 'c'.repeat(64)])).rows[0].v
  }

  it('shares the original total, includes prior spend and blocks the next file at the exact limit', async () => {
    const bundle = await open(2)
    const [a, b] = await attach(bundle)
    await db.query('update book_pdf_cost_control set prior_usd=6 where document_id=$1', [a.doc])
    await db.query('update book_pdf_cost_control set prior_usd=3.999738 where document_id=$1', [b.doc])
    expect(await summary(a)).toMatchObject({ allowed: true, limit_usd: 10, bundle_limit_usd: 10, call_limit: 1000 })
    expect(await reserve(a)).toMatchObject({ allowed: true, next_usd: 0.000262 })
    expect(await summary(b)).toMatchObject({ allowed: false, reason: 'bundle_budget_exceeded', bundle_reserved_usd: 0.000262 })
    const rows = (await db.query<{ v: { files: { limit_usd: number }[] }[] }>('select book_pdf_bundle_read($1) v', [bundle.teacher])).rows[0].v
    expect(rows[0].files.map((file) => file.limit_usd)).toEqual([10,10])
  })

  it('rounds up each reservation before comparing the total even when the sum without rounding would fit', async () => {
    const [a, b] = await attach(await open(2))
    // Two $0.0001305 estimates reserve $0.000262, one microdollar more than the balance.
    await db.query('update book_pdf_cost_control set prior_usd=9.999739 where document_id=$1', [b.doc])
    expect(await reserve(a)).toMatchObject({ allowed: false, reason: 'bundle_budget_exceeded' })
    expect(await summary(b)).toMatchObject({ bundle_reserved_usd: 0 })
  })

  it('keeps pilot checks and never changes pre-existing limits or clears quality holds', async () => {
    const [a] = await attach(await open(4))
    expect(await summary(a)).toMatchObject({ limit_usd: 20, bundle_limit_usd: 20, phase: 'pilot' })
    expect(await reserve(a, 600000)).toMatchObject({ allowed: false, reason: 'pilot_budget_exceeded' })
    const [held] = await attach(await open(2), { existing: true })
    expect(await summary(held)).toMatchObject({ limit_usd: 3, allowed: false, reason: 'quality_failure_rate' })
  })

  it('keeps the previous file limit on single files, legacy jobs and bundles opened before migration', async () => {
    for (const [item] of [await attach(await open(1)), await attach(await open(2), { legacy: true }), await attach(earlier)]) {
      expect(await summary(item)).toMatchObject({ limit_usd: 5 })
    }
  })
})
