import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'

const migration = 'supabase/migrations/20261215000100_openai_batch_cost.sql'
describe('OpenAI payment ledger', () => {
  let db: PGlite
  beforeAll(async () => {
    db = new PGlite()
    await db.exec(`create role anon; create role authenticated; create role service_role;
      create table public.pdf_import_job(id uuid primary key,teacher_id uuid,kind text,target_id uuid,payload jsonb default '{}',status text,stage text,
       lease_token uuid,lease_expires_at timestamptz,attempt int default 0,error text,updated_at timestamptz default now());
      create table public.book_pdf_document(id uuid primary key,teacher_id uuid,exam_bank_id uuid);
      create table public.exam_bank(id uuid primary key,teacher_id uuid);
      create table public.pdf_import_checkpoint(job_id uuid,call_key text,value jsonb,created_at timestamptz default now(),primary key(job_id,call_key));
      grant all on public.pdf_import_job,public.book_pdf_document,public.exam_bank,public.pdf_import_checkpoint to service_role;`)
    for (const name of ['20261021150000_book_pdf_batches.sql','20261023113525_exam_bank_batch_imports.sql','20261021000001_cost_management.sql','20261029113902_book_pdf_cost_controls.sql','20261101114827_book_haiku55_batch_pricing.sql']) {
      await db.exec(readFileSync('supabase/migrations/'+name,'utf8'))
    }
    await db.exec(readFileSync(migration,'utf8'))
  },120000)
  afterAll(async () => { await db?.close() })
  async function fixture() {
    const job=randomUUID(),doc=randomUUID(),token=randomUUID()
    await db.query('insert into book_pdf_document(id) values($1)',[doc])
    await db.query(`insert into pdf_import_job(id,target_id,kind,status,lease_token,lease_expires_at) values($1,$2,'bank_book','running',$3,now()+interval '1 hour')`,[job,doc,token])
    return {job,doc,token}
  }
  const key=(n:number)=>n.toString(16).padStart(64,'a')
  const reserve=async(f:Awaited<ReturnType<typeof fixture>>,p: {batch:string;estimates:unknown[];meta:unknown[]},protocol='a'.repeat(64)) =>
    (await db.query<{info:{allowed:boolean,reason:string,reserved_usd:number,spent_usd:number}}>('select book_pdf_cost_reserve($1,$2,$3,$4,$5) info',[f.job,f.token,p.batch,JSON.stringify(p.estimates),protocol])).rows[0].info
  it('uses the pinned provider and settles a Batch response once, even with a dated snapshot', async () => {
    const f = await fixture()
    await db.query(`update pdf_import_job set payload='{"llmRoute":{"provider":"openai"}}' where id=$1`, [f.job])
    const meta = [{ key: key(15), task: 'book.auditSource', model: 'gpt-6.2-sol', unitKey: 'unit-15', maxOutputTokens: 14192 }]
    const batch = (await db.query<{ id: string }>('select * from book_pdf_batch_prepare($1,$2,$3)', [f.job, f.token, JSON.stringify(meta)])).rows[0].id
    const estimates = [{ key: key(15), unitKey: 'unit-15', inputLimit: 25000, maxOutputTokens: 14192 }]
    expect((await reserve(f, { batch, estimates, meta })).allowed).toBe(true)
    const update = (state: string, id: string) => db.query('select book_pdf_batch_update($1,$2,$3,$4,$5,$6)', [f.job, f.token, batch, state, id, JSON.stringify({ [key(15)]: 'succeeded' })])
    await expect(update('submitted', 'msgbatch_invalid')).rejects.toThrow('invalid provider')
    await update('submitted', 'batch_test')
    await expect(update('ended', 'batch_different')).rejects.toThrow('batch id changed')
    await update('ended', 'batch_test')
    const result = { usage: { inputTokens: 1000, outputTokens: 100, cacheReadTokens: 1000, cacheWriteTokens: 1000 },
      execution: { provider: 'openai', responseModel: 'gpt-6.2-sol-2026-12-01', batchId: 'batch_test' } }
    await db.query('insert into pdf_import_checkpoint(job_id,call_key,value) values($1,$2,$3)', [f.job, 'batch-result:' + key(15), JSON.stringify({ result })])
    for (let i = 0; i < 2; i++) await db.query('select pdf_batch_record_usage($1,$2,$3,$4)', [f.job, f.token, batch, 'test'])
    await db.exec("select pdf_batch_backfill_usage('test')")
    const rows = (await db.query("select provider, model, service_tier from cost_usage_event where request_id=$1", ['pdf-batch:' + batch + ':' + key(15)])).rows
    expect(rows).toEqual([{ provider: 'openai', model: 'gpt-6.2-sol', service_tier: 'batch' }])
    const totals = await db.query<{ usd: number }>("select estimated_usd::float usd from cost_usage_summary(now()-interval '1 hour',now()+interval '1 hour','test') where provider='openai'")
    expect(totals.rows[0].usd).toBeCloseTo(0.0028, 7)
  })

  it('prices long context per request including cache and reasoning, preserving unknown model holds', async () => {
    for (const [model, amount] of [['gpt-6.2-sol', .6075], ['gpt-6-luna', .030375], ['gpt-6.1-terra', .30375], ['gpt-6.3-astra', 2.43], ['unknown', null]]) {
      const args = { inputTokens: 300000, outputTokens: 1000, cacheReadTokens: 0, cacheWriteTokens: 0 }
      const row = (await db.query<{ usd: number | null }>('select pdf_batch_token_cost($1,$2)::float usd', [model, JSON.stringify(args)])).rows[0]
      expect(row.usd).toBe(amount)
    }
  })
})
