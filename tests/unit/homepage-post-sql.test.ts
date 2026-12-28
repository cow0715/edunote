import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { PGlite } from '@electric-sql/pglite'
import { afterAll, afterEach, beforeAll, beforeEach, expect, it } from 'vitest'
import { block, flatten, toPublic, type Document } from '@/components/homepage/studio/model'
import { ready, type Item } from '@/components/homepage/studio/catalog'
import { newAudience } from '@/components/homepage/studio/audience'

const editor = randomUUID(), teacher = randomUUID(), other = randomUUID(), staff = randomUUID()
const first = randomUUID(), second = randomUUID(), archived = randomUUID(), foreign = randomUUID()
const file = randomUUID() + '.pdf', image = randomUUID() + '.webp', media = randomUUID()
const classes = { ...newAudience(), course: 'classes' as const, classIds: [first, second], parents: true }
const resource: Item = {
  ...block('practice', '특정 반 전용', '본문', media), section: 'resource', audience: classes,
  fields: { file }, kind: 'slides', photos: [{ image, alt: '수업 전용 사진' }],
}
const doc = (...items: Item[]): Document => ({
  brand: '영어', channel: '', phones: '', blocks: [block('cover', '홈페이지'), ...items],
})
const web = (d: Document) => flatten(toPublic(ready(d)))
const migration = (name: string) => readFileSync('supabase/migrations/' + name + '.sql', 'utf8')

let db: PGlite
async function value<T = unknown>(expression: string, params: unknown[] = []) {
  const { rows } = await db.query<{ result: T }>('select ' + expression + ' as result', params)
  return rows[0].result
}
const save = (draft: Document, published: Document | null, expected: string | null = null) =>
  value<string>('save_homepage_with_audience($1,$2,$3,$4)', [expected, flatten(draft), published, !!published])
async function refused(action: () => Promise<unknown>, error: RegExp) {
  await db.exec('savepoint attempt')
  try {
    await expect(action()).rejects.toThrow(error)
  } finally {
    await db.exec('rollback to attempt; release attempt')
  }
}
async function as(role: 'anon' | 'authenticated' | 'service_role', uid = '') {
  await db.exec(`reset role; set local test.uid = '${uid}'; set local role ${role}`)
}

beforeAll(async () => {
  db = new PGlite()
  await db.exec(`
    create role anon; create role authenticated; create role service_role bypassrls;
    create schema auth;
    create table auth.users(id uuid primary key);
    create function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('test.uid',true),'')::uuid
    $$;
    create table public.teacher(id uuid primary key, auth_id uuid unique, approval_status text);
    create table public.class(id uuid primary key, teacher_id uuid, archived_at timestamptz);
    insert into auth.users values ('${editor}'), ('${staff}');
    insert into teacher values ('${teacher}','${editor}','approved'), ('${other}','${staff}','approved');
    insert into class values ('${first}','${teacher}',null), ('${second}','${teacher}',null),
      ('${archived}','${teacher}',now()), ('${foreign}','${other}',null);
    grant usage on schema auth to authenticated;
    grant select on public.teacher to authenticated;
    create schema storage;
    create table storage.buckets(id text primary key,name text,public boolean,file_size_limit integer,allowed_mime_types text[]);
    create table storage.objects(bucket_id text,name text);
    alter table storage.objects enable row level security;
    grant usage on schema storage to anon, authenticated, service_role;
    grant select on storage.objects to anon, authenticated, service_role;
    insert into storage.objects values ('homepage-files','${file}'), ('homepage-images','${image}');
  `)
  for (const name of ['20261213064251_homepage_editor', '20261214063000_homepage_image_storage',
    '20261214091000_homepage_history', '20261214100000_homepage_community']) await db.exec(migration(name))
  await db.exec(`
    insert into homepage_editor values ('${editor}');
    insert into homepage_media (id,data) values ('${media}','data:image/webp;base64,UklGRg==');
  `)
  const sql = migration('20261214210000_homepage_post_audience')
  await db.exec(sql)
  await db.exec(sql)
}, 90000)

beforeEach(async () => {
  await db.exec('begin')
  await as('authenticated', editor)
})
afterEach(async () => { await db.exec('rollback; reset role') })
afterAll(async () => { await db?.close() })

it('matches the real editor projection and keeps class, parent, private gallery and legacy data separate', async () => {
  const original = doc(resource, block('news', '기존 공지'), block('blank'),
    { ...block('review', '승인 전'), section: 'review' },
    { ...block('a', '숨김 학원'), section: 'academy', visible: false },
    { ...block('s', '숨김 시간표'), section: 'schedule', fields: { academy: 'a' } },
    { ...block('both', '공통'), section: 'notice', audience: { ...newAudience(), web: true } })
  const published = web(original)
  await save(original, published)
  expect(await value("(select body from homepage_document where kind='draft')")).toEqual(flatten(original))
  await as('anon')
  expect(await value('(select body from homepage_document)')).toEqual(published)
  expect(published.blocks.map(b => b.id)).toEqual(['cover', 'news', 'both'])
  expect(JSON.stringify(published)).not.toMatch(/audience|classIds|특정 반 전용/)
  await as('service_role')
  const { rows } = await db.query('select * from homepage_course_post order by id')
  const courseCopy = { ...resource }
  delete courseCopy.audience
  expect(rows).toEqual([
    { teacher_id: teacher, id: 'both', scope: 'all', class_ids: [], parents: false, body: published.blocks[2] },
    { teacher_id: teacher, id: resource.id, scope: 'classes', class_ids: classes.classIds, parents: true,
      body: courseCopy },
  ])
  expect(await value('(select id from homepage_media where data is not null)')).toBe(media)
  expect(await value("has_table_privilege('homepage_course_post','insert')")).toBe(false)
})

it('protects public and private files during a public → private transition even with another permissive policy', async () => {
  const both = doc({ ...resource, audience: { ...classes, web: true } })
  const revision = await save(both, web(both))
  await as('anon')
  expect(await value('(select count(*)::int from storage.objects)')).toBe(2)
  expect(await value('(select id from homepage_media)')).toBe(media)
  await as('authenticated', editor)
  await save(doc(resource), web(doc(resource)), revision)
  await db.exec('reset role; create policy too_broad on storage.objects for select using (true)')
  for (const role of ['anon', 'authenticated'] as const) {
    await as(role, role === 'anon' ? '' : staff)
    expect(await value('(select count(*)::int from storage.objects)')).toBe(0)
    expect(await value('(select count(*)::int from homepage_media)')).toBe(0)
    expect(await value('(select count(*)::int from homepage_document)')).toBe(1)
  }
  await as('authenticated', editor)
  expect(await value('(select count(*)::int from storage.objects)')).toBe(2)
  expect(await value('(select body from homepage_history)')).toEqual(web(both))
})

it('preserves the old news attachment and normalizes its course copy only', async () => {
  const news = { ...block('news', '알림'), fields: { file }, audience: { ...newAudience(), web: true } }
  await save(doc(news), web(doc(news)))
  await as('anon')
  expect(await value('(select name from storage.objects)')).toBe(file)
  await as('service_role')
  expect(await value("(select body->>'section' from homepage_course_post)")).toBe('notice')
})

it('does not replace live posts on draft save, stale revision or failed publication, and replaces only this teacher', async () => {
  const initial = doc(resource)
  const firstVersion = await save(initial, web(initial))
  const hidden = doc({ ...resource, visible: false, audience: { ...classes, classIds: [archived] } })
  const version = await save(hidden, null, firstVersion)
  await refused(() => save(hidden, web(hidden), firstVersion), /homepage_conflict/)
  await refused(() => save(hidden, doc(block('unexpected', '위조')), version), /homepage_invalid_publication/)
  await db.exec(`reset role; insert into homepage_course_post values ('${other}', 'practice', '{}', 'all', '{}', false)`)
  expect(await value('(select count(*)::int from homepage_course_post)')).toBe(2)
  await as('authenticated', editor)
  await save(hidden, web(hidden), version)
  await as('service_role')
  expect(await value('(select teacher_id from homepage_course_post)')).toBe(other)
})

it('rejects unknown, archived, foreign, malformed and duplicate classes and incomplete active targets', async () => {
  for (const id of [archived, foreign, randomUUID(), 'bad-id', first]) {
    const bad = doc({ ...resource, audience: { ...classes, classIds: [first, id] } })
    await refused(() => save(bad, doc()), /homepage_invalid_classes/)
  }
  for (const audience of [null, { ...classes, classIds: [] }, { ...classes, web: 'true' },
    { ...newAudience(), course: 'off' }, { ...newAudience(), classIds: [first] }]) {
    const bad = doc({ ...resource, audience } as Item)
    await refused(() => save(bad, doc()), /homepage_invalid_audience/)
  }
  await refused(() => save(doc({ ...resource, section: 'review' }), doc()), /homepage_invalid_audience/)
})

it('rejects forged output, nested target metadata, orphan photos and shared private assets', async () => {
  const draft = doc(resource)
  for (const forged of [flatten(draft), doc(block('practice', resource.title)), doc(flatten(draft).blocks.at(-1)!),
    { ...doc(), brand: '위조' }]) {
    await refused(() => save(draft, forged), /homepage_invalid_publication/)
  }
  for (const key of ['classIds', 'audience']) {
    const malformed = doc({ ...block('leak', '공개'), fields: { [key]: first } })
    await refused(() => save(malformed, malformed), /homepage_invalid_publication/)
  }
  const orphan = doc({ ...block('img', '', '', image), group: 'missing' })
  await refused(() => save(orphan, orphan), /homepage_invalid_document/)
  await refused(() => save(doc(resource, resource), doc()), /homepage_invalid_document/)
  for (const ref of [{ image }, { image: media }, { fields: { file } }]) {
    const duplicate = doc(resource, { ...block('outside', '홈페이지'), section: 'notice', ...ref })
    await refused(() => save(duplicate, web(duplicate)), /homepage_shared_asset/)
  }
})

it('blocks direct writes, the old RPC, private reads and unapproved or non-editor callers', async () => {
  for (const role of ['anon', 'authenticated'] as const) {
    await as(role, role === 'authenticated' ? editor : '')
    expect(await value("to_regprocedure('public.save_homepage(uuid,jsonb,jsonb,boolean)')")).toBeNull()
    expect(await value("has_table_privilege('homepage_document','insert,update,delete')")).toBe(false)
    await refused(() => db.query('select * from homepage_course_post'), /permission denied/)
    await refused(() => db.query("update homepage_document set body='{}'"), /permission denied/)
    if (role === 'anon') await refused(() => save(doc(), doc()), /permission denied/)
  }
  await as('authenticated', staff)
  await refused(() => save(doc(), doc()), /insufficient_privilege|insufficient privilege/i)
  await db.exec("reset role; update teacher set approval_status='blocked'")
  await as('authenticated', editor)
  await refused(() => save(doc(), doc()), /insufficient_privilege|insufficient privilege/i)
})

it('keeps privileged helpers outside the Data API and restricts the invoker to editors', async () => {
  expect(await value("to_regprocedure('public.homepage_asset_visible(text,text)')")).toBeNull()
  expect(await value("(select prosecdef from pg_proc where oid='public.save_homepage_with_audience(uuid,jsonb,jsonb,boolean)'::regprocedure)")).toBe(false)
  expect(await value("has_schema_privilege('homepage_private','create')")).toBe(false)
  await as('anon')
  expect(await value("has_schema_privilege('homepage_private','usage')")).toBe(false)
  await as('service_role')
  expect(await value("has_function_privilege('public.save_homepage_with_audience(uuid,jsonb,jsonb,boolean)','execute')")).toBe(false)
  expect(await value("has_schema_privilege('homepage_private','usage')")).toBe(false)
})

it('rejects a broader PostgREST grant and permissive policy on private snapshots', async () => {
  await save(doc(resource), web(doc(resource)))
  await db.exec(`reset role;
    grant select on homepage_course_post to authenticated, anon;
    create policy unintended on homepage_course_post for select using (true)`)
  for (const role of ['anon', 'authenticated'] as const) {
    await as(role, role === 'anon' ? '' : editor)
    expect(await value('(select count(*)::int from homepage_course_post)')).toBe(0)
  }
})

it('exempts only published reads on the development copy, even with unrelated grants', async () => {
  // Strip the outer transaction only here so afterEach can roll back the whole fixture.
  const patch = migration('20261215090000_dev_public_board_assets').replace('begin;', '').replace('commit;', '')
  await db.exec('reset role')
  await db.exec(patch)
  expect(await value("not exists (select from pg_policies where policyname like 'dev_copy_%')")).toBe(true)
  await db.exec(`
    grant usage on schema auth to anon;
    grant insert, delete, update on storage.objects to anon;
    insert into storage.objects values ('other','${file}'), ('homepage-files','hidden.pdf'),
      ('homepage-images','hidden.webp'), ('homepage-inquiries','${image}');
    create policy dev_copy_deny_anon on storage.objects as restrictive for all to anon using(false) with check(false);
    create policy permissive_copy on storage.objects for all to anon using(true) with check(true)
  `)
  await as('authenticated', editor)
  const both = doc({ ...resource, audience: { ...classes, web: true } })
  const revision = await save(both, web(both))
  await as('anon')
  expect(await value('(select count(*)::int from storage.objects)')).toBe(0)
  await db.exec('reset role')
  await db.exec(patch)
  await db.exec(patch)
  await as('anon')
  expect(await value('(select array_agg(name order by name) from storage.objects)')).toEqual([file,image].sort())
  expect((await db.query("delete from storage.objects returning name")).rows).toHaveLength(0)
  expect((await db.query("update storage.objects set name='test' returning name")).rows).toHaveLength(0)
  await refused(() => db.query("insert into storage.objects values ('homepage-files','new.pdf')"), /row-level security/i)
  await as('authenticated', editor)
  await save(doc(resource), web(doc(resource)), revision)
  await as('anon')
  expect(await value('(select count(*)::int from storage.objects)')).toBe(0)
})

// Exercise the upgrade on top of the existing writer, including legacy posts.
// Stay in the per-test transaction so the previous schema remains covered above.
async function scopedEditor() {
  const sql = migration('20261215100000_homepage_scoped_publish').replace('begin;', '').replace('commit;', '')
  await db.exec('reset role')
  await db.exec(sql)
  await db.exec(sql)
  await as('authenticated', editor)
}
function scoped(draft: Document, expected: string | null, postId: string | null, published: Document | null = null) {
  return value<string>('save_homepage_scoped($1,$2,$3,$4,$5)',
    [expected, flatten(draft), published, postId !== null || published !== null, postId])
}
const live = () => value<Document>("(select body from homepage_document where kind='public')")
const posts = () => value<Item[]>('read_homepage_posts()')
const webPost: Item = { ...block('notice', '등록 공지'), section: 'notice', audience: { ...newAudience(), web: true } }

it('isolates post publication, pending changes, website-only batches and restoration history', async () => {
  const legacy = block('news','기존 공지')
  const original = doc(legacy, resource)
  let revision = await save(original, web(original))
  await scopedEditor()
  const staged = { ...legacy, title:'임시 수정', pending:true }
  const draft = { ...doc(staged, resource, webPost), brand: '수정 중인 브랜드' }
  revision = await scoped(draft, revision, null)
  expect(await live()).toEqual(web(original))
  await refused(() => scoped(draft, revision, legacy.id), /homepage_invalid_publication/)
  const before = revision
  revision = await scoped(draft, revision, webPost.id)
  expect(await live()).toEqual(web(doc(legacy, webPost)))
  expect(await value('(select count(*)::int from homepage_history)')).toBe(0)
  expect(await posts()).toEqual([
    { ...legacy, section:'notice', audience:{web:true,course:'off',classIds:[],parents:false} },
    webPost, resource,
  ])
  await refused(() => scoped(draft, before, webPost.id), /homepage_conflict/)
  await refused(() => scoped(draft, revision, null, web(draft)), /homepage_invalid_publication/)
  const layout = { ...doc(), brand:draft.brand }
  revision = await scoped(draft, revision, null, layout)
  expect(await live()).toEqual({ ...web(doc(legacy, webPost)), brand:draft.brand })
  expect(await value('(select count(*)::int from homepage_history)')).toBe(1)
  expect((await posts()).map(row => row.title)).toEqual([legacy.title,webPost.title,resource.title])
  // A missing target withdraws that post only from both channels.
  revision = await scoped(doc(staged, resource), revision, webPost.id)
  expect((await posts()).map(row => row.id)).toEqual(['news',resource.id])
  expect(await live()).toEqual({ ...web(doc(legacy)), brand:draft.brand })
  await scoped(doc(staged, resource), revision, null)
  expect(await value('(select count(*)::int from homepage_history)')).toBe(1)
})

it('publishes only the selected gallery, revokes files immediately and retains other targets', async () => {
  await scopedEditor()
  const both = { ...resource, pending:false, audience:{ ...classes, web:true } }
  const input = { ...doc(both,webPost), phones:'비공개 연락처' }
  let revision = await scoped(input, null, both.id)
  expect(await live()).toEqual({ ...web(doc(both)), brand:'추지혜 영어',
    blocks:web(doc({ ...resource, audience:both.audience })).blocks.slice(1) })
  expect(await posts()).toEqual([{ ...resource, audience:both.audience }])
  await as('anon')
  expect(await value('(select count(*)::int from storage.objects)')).toBe(2)
  await as('authenticated',editor)
  revision = await scoped(doc(resource,webPost), revision, resource.id)
  expect(await posts()).toEqual([resource])
  await as('anon')
  expect(await value('(select count(*)::int from storage.objects)')).toBe(0)
  await as('authenticated',editor)
  await db.exec('reset role; update class set archived_at = now()')
  await as('authenticated',editor)
  await refused(() => scoped(input, revision, both.id), /homepage_invalid_classes/)
  revision = await scoped(doc(resource,webPost), revision, webPost.id)
  const hidden = { ...resource, visible:false, pending:true }
  await scoped(doc(hidden,webPost), revision, resource.id)
  expect(await posts()).toEqual([webPost])
})

it('rejects mixed scopes, unsafe file reuse and unauthorized readers and writers after upgrade', async () => {
  await scopedEditor()
  const revision = await scoped(doc(resource), null, resource.id)
  expect(await live()).toBeNull()
  for (const duplicate of [{image}, {image:media}, {fields:{file}}]) {
    // The restricted original is not in the submitted draft but remains live.
    await refused(() => scoped(doc({...webPost,...duplicate}), revision, webPost.id), /homepage_shared_asset/)
  }
  await refused(() => scoped(doc(), revision, 'cover'), /homepage_invalid_publication/)
  await refused(() => scoped(doc(webPost), revision, webPost.id, doc()), /homepage_invalid_publication/)
  await refused(() => scoped(doc({...webPost, fields:{classIds:first}}), revision, webPost.id), /homepage_invalid_publication/)
  expect(await posts()).toEqual([resource])
  expect(await value("to_regprocedure('public.save_homepage_with_audience(uuid,jsonb,jsonb,boolean)')")).toBeNull()
  expect(await value("has_function_privilege('homepage_private.save_homepage_with_audience(uuid,jsonb,jsonb,boolean)','execute')")).toBe(false)
  await as('anon')
  await refused(posts, /permission denied/)
  await refused(() => scoped(doc(webPost), revision, webPost.id), /permission denied/)
  await as('authenticated',staff)
  await refused(posts, /insufficient_privilege|insufficient privilege/i)
  await refused(() => scoped(doc(), revision, null), /insufficient_privilege|insufficient privilege/i)
  await db.exec('reset role; update teacher set approval_status = \'blocked\'')
  await as('authenticated',editor)
  await refused(posts, /insufficient_privilege|insufficient privilege/i)
  await refused(() => scoped(doc(), revision, null), /insufficient_privilege|insufficient privilege/i)
})

it('does not let unrelated temporary file reuse block an urgent notice', async () => {
  await scopedEditor()
  const publicItem: Item = { ...block('profile','연간 일정','',image), section:'profile' }
  const website = doc(publicItem)
  let revision = await scoped(website, null, null, website)
  const hidden = { ...resource, visible:false, pending:true }
  const draft = doc(publicItem, hidden, webPost)
  revision = await scoped(draft, revision, null)
  revision = await scoped(draft, revision, webPost.id)
  expect(await live()).toEqual(web(doc(publicItem, webPost)))
  await refused(() => scoped(doc(publicItem,resource,webPost), revision, resource.id), /homepage_shared_asset/)
  await refused(() => scoped(draft, revision, null, website), /homepage_shared_asset/)
})

async function editorialEditor() {
  const sql = migration('20261215190249_homepage_editorial_posts').replace('begin;', '').replace('commit;', '')
  await db.exec('reset role')
  await db.exec(sql)
  await db.exec(sql)
  await as('authenticated', editor)
}
const review: Item = { ...block('feedback', '', '수업 후기'), section:'review', fields:{approved:'yes'} }
const faq: Item = { ...block('faq-1', '교재는 어디서 구하나요?', '수업 첫날 배부합니다.'), section:'faq' }

it('upgrades legacy reviews and FAQ entries in place and keeps both out of site-only publications and history', async () => {
  await scopedEditor()
  const legacy = [block('legacy','q．예전 질문','답변'), block('q2','Q. 질문','답변'),
    {...block('q3','질문','답변'), kind:'faq' as const}]
  const explicit: Item = {...block('banner','Q. 제목은 질문처럼 보이지만 배너입니다'),section:'banner'}
  const original = doc(explicit, review, ...legacy)
  let revision = await scoped(original, null, null, flatten(original))
  await editorialEditor()
  expect(await live()).toEqual(flatten(original))
  expect(await posts()).toEqual([review,...legacy.map(b => ({...b,section:'faq'}))])
  const edited = { ...review, text:'수정 중', pending:true }
  const partial = { ...faq, text:'', pending:true }
  const draft = doc(explicit, edited, partial, ...legacy)
  revision = await scoped(draft, revision, null)
  await refused(() => scoped(draft, revision, review.id), /homepage_invalid_publication/)
  await refused(() => scoped(draft, revision, faq.id), /homepage_invalid_publication/)
  await refused(() => scoped(draft, revision, null, flatten(original)), /homepage_invalid_publication/)
  const next = { ...draft, brand:'새 이름' }
  revision = await scoped(next, revision, null, {...doc(explicit), brand:next.brand})
  expect(await live()).toEqual({...flatten(original), brand:next.brand})
  const changed = { ...review, text:'새 후기' }
  revision = await scoped(doc(changed,faq,...legacy), revision, review.id)
  revision = await scoped(doc(changed,faq,...legacy), revision, faq.id)
  expect((await live()).brand).toBe(next.brand)
  expect((await posts()).slice(-2)).toEqual([changed,faq])
  revision = await scoped(doc({ ...changed, visible:false },faq,...legacy), revision, review.id)
  await scoped(doc(...legacy), revision, faq.id)
  expect(await posts()).toEqual(legacy.map(b => ({...b,section:'faq'})))
  expect(await value('(select count(*)::int from homepage_history)')).toBe(1)
})

it('allows partial drafts and image reviews but requires complete FAQ and approval at publication', async () => {
  await scopedEditor()
  await editorialEditor()
  const partial = { ...faq, title:'', pending:true }
  let revision = await scoped(doc(partial, { ...review, text:'', title:'수정 중', pending:true }), null, null)
  expect(await posts()).toEqual([])
  for (const invalid of [{ ...review, fields:{ approved:'no' } }, { ...review, fields:{} }, { ...review, text:' ' },
    { ...faq, title:' ' }, { ...faq, text:'\n' }]) {
    await refused(() => scoped(doc(invalid as Item), revision, invalid.id), /homepage_invalid_publication/)
  }
  for (const item of [review,faq]) {
    await refused(() => scoped(doc({...item, audience:newAudience()}), revision, item.id), /homepage_invalid_audience/)
  }
  const imageOnly = { ...review, text:'', image, alt:'수강후기' }
  revision = await scoped(doc(imageOnly), revision, imageOnly.id)
  expect(await posts()).toEqual([imageOnly])
  await as('anon')
  expect(await value('(select array_agg(name) from storage.objects)')).toEqual([image])
  await refused(posts, /permission denied/)
  await as('authenticated',editor)
  await scoped(doc(), revision, imageOnly.id)
  await as('anon')
  expect(await value('(select count(*)::int from storage.objects)')).toBe(0)
})

it('keeps course-only material private and prevents relabeling an existing post as another kind', async () => {
  await scopedEditor()
  await editorialEditor()
  let revision = await scoped(doc(resource), null, resource.id)
  for (const item of [review,faq]) {
    await refused(() => scoped(doc({...item, id:resource.id}), revision, resource.id), /homepage_invalid_publication/)
    await refused(() => scoped(doc({...item, image}), revision, item.id), /homepage_shared_asset/)
  }
  revision = await scoped(doc(resource,faq), revision, faq.id)
  await refused(() => scoped(doc({...webPost,id:faq.id}), revision, faq.id), /homepage_invalid_publication/)
  expect(await posts()).toEqual([faq,resource])
  await as('authenticated',staff)
  await refused(posts, /insufficient_privilege|insufficient privilege/i)
  await refused(() => scoped(doc(review), revision, review.id), /insufficient_privilege|insufficient privilege/i)
})

it('publishes only the opted-in title to anonymous visitors and removes it on unlisting', async()=>{
  await scopedEditor()
  await editorialEditor()
  await db.exec('reset role')
  await db.exec(migration('20261226130000_homepage_locked_titles'))
  await as('authenticated',editor)
  const locked={...resource,fields:{...resource.fields,listing:'locked'}}
  let rev=await scoped(doc(locked),null,locked.id)
  const titles=()=>value("coalesce((select jsonb_agg(t) from homepage_locked_titles() t),'[]')")
  await as('anon')
  expect(await titles()).toEqual([{id:resource.id,title:resource.title,board:'resources',family:true}])
  await as('authenticated',editor)
  rev=await scoped(doc(resource),rev,resource.id)
  await as('anon')
  expect(await titles()).toEqual([])
  await as('authenticated',editor)
  const video={...locked,fields:{...locked.fields,video:'yes'},audience:{...classes,parents:false}}
  rev=await scoped(doc(video),rev,video.id)
  await as('anon')
  expect(await titles()).toEqual([{id:video.id,title:video.title,board:'replay',family:false}])
  await as('authenticated',editor)
  await scoped(doc({...video,visible:false}),rev,video.id)
  await as('anon')
  expect(await titles()).toEqual([])
})

it('protects extra attachments across publication, restriction and reuse', async () => {
  await scopedEditor()
  await db.exec('reset role')
  await db.exec(migration('20261228100000_homepage_multiple_files'))
  await as('authenticated',editor)
  const privatePost = {...resource, fields:{file: randomUUID()+'.pdf'},
    extraFiles:[{file, filename:'문제.pdf'}], link:'https://example.org/a', extraLinks:['https://example.org/b']}
  const both = {...privatePost, audience:{...classes,web:true}}
  let revision = await scoped(doc(both),null,both.id)
  expect(await posts()).toEqual([both])
  await as('anon')
  expect(await value('(select count(*)::int from storage.objects)')).toBe(2)
  await as('authenticated',editor)
  revision = await scoped(doc(privatePost),revision,privatePost.id)
  await as('anon')
  expect(await value('(select count(*)::int from storage.objects)')).toBe(0)
  await as('authenticated',editor)
  await refused(() => scoped(doc({...webPost,fields:{file}}),revision,webPost.id), /homepage_shared_asset/)
})
