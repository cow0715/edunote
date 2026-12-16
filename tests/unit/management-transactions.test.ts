import { PGlite } from '@electric-sql/pglite'
import { drizzle } from 'drizzle-orm/pglite'
import { afterAll, beforeAll, expect, it, vi } from 'vitest'
import type { TeacherTransaction } from '@/lib/db/transaction'
import { DEFAULT_CATEGORIES, resetConceptDefaults } from '@/lib/services/concept-defaults'

vi.mock('server-only', () => ({}))

const teacherId = '00000000-0000-4000-8000-000000000002'
let db: PGlite

beforeAll(async () => {
  db = new PGlite()
  await db.exec(`
    create table concept_category (exam_scope text default 'legacy',
      id uuid primary key default gen_random_uuid(), teacher_id uuid, name text, sort_order int
    );
    create table concept_tag (exam_scope text default 'legacy',
      teacher_id uuid, concept_category_id uuid references concept_category, name text, sort_order int
    );
  `)
}, 30000)
afterAll(async () => { await db?.close() })

const reset = () => drizzle(db).transaction(tx =>
  resetConceptDefaults({ teacherId, tx: tx as unknown as TeacherTransaction['tx'] }))
const readTags = () => db.query(`
  select c.name as category, t.name as tag from concept_category c
  join concept_tag t on t.concept_category_id = c.id
  order by c.sort_order, t.sort_order
`)

it('restores the ordered defaults and rolls back deletions if replacement fails', async () => {
  await reset()
  const expected = DEFAULT_CATEGORIES.flatMap(category =>
    category.tags.map(tag => ({ category: category.name, tag })))
  expect((await readTags()).rows).toEqual(expected)

  await db.exec("update concept_tag set name = 'custom' where sort_order = 0")
  const before = await readTags()
  await db.exec(`
    create function reject_tag() returns trigger language plpgsql as $$
    begin raise exception 'injected tag failure'; end $$;
    create trigger reject_tag before insert on concept_tag for each row execute function reject_tag();
  `)
  await expect(reset()).rejects.toThrow()
  expect((await readTags()).rows).toEqual(before.rows)
})
