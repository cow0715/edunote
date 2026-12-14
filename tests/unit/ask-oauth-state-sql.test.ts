import {createHash} from 'node:crypto'
import {readFileSync} from 'node:fs'
import {PGlite} from '@electric-sql/pglite'
import {afterAll, afterEach, beforeAll, describe, expect, it} from 'vitest'

const digest = (value:string) => createHash('sha256').update(value).digest('hex')

describe('homepage question sign-in without course tables', () => {
  let db:PGlite
  beforeAll(async () => {
    db = new PGlite()
    await db.exec(`
      create role anon;
      create role authenticated;
      create role service_role bypassrls;
      create table public.homepage_question(id uuid primary key);
      alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
    `)
    for (const file of ['20261214183000_homepage_ask_session.sql', '20261214190000_ask_oauth_state.sql']) {
      await db.exec(readFileSync('supabase/migrations/'+file, 'utf8'))
    }
  }, 30000)
  afterEach(async () => { await db.exec('reset role') })
  afterAll(async () => { await db.close() })

  it.each(['anon','authenticated'])('denies %s access to both server-only tables', async role => {
    await db.exec('set role '+role)
    for (const table of ['ask_oauth_state','homepage_ask_session']) {
      await expect(db.query('select * from public.'+table)).rejects.toMatchObject({code:'42501'})
      await expect(db.query('delete from public.'+table)).rejects.toMatchObject({code:'42501'})
      const result = await db.query(`select has_any_column_privilege($1,'INSERT') as can_insert,
        has_any_column_privilege($1,'UPDATE') as can_update`, ['public.'+table])
      expect(result.rows).toEqual([{can_insert:false,can_update:false}])
    }
  })

  const consume = async (proof:string) => (await db.query(`
    delete from public.ask_oauth_state where proof_hash=$1 and expires_at>now() returning view
  `, [proof])).rows

  it('consumes the matching browser proof once and leaves other sign-ins intact', async () => {
    const first = digest('state-1.browser-a')
    const second = digest('state-2.browser-b')
    await db.exec('set role service_role')
    const created = await db.query(`
      insert into public.ask_oauth_state(proof_hash,view) values($1,'write'),($2,'mine')
      returning expires_at=now()+interval '10 minutes' as short_lived
    `, [first,second])
    expect(created.rows).toEqual([{short_lived:true},{short_lived:true}])
    expect(await consume(digest('state-1.browser-b'))).toEqual([])
    const results = await Promise.all([consume(first),consume(first)])
    expect(results.flat()).toEqual([{view:'write'}])
    expect(await consume(second)).toEqual([{view:'mine'}])
  })

  it('rejects invalid views and hashes and never consumes expired requests', async () => {
    const expired = digest('expired')
    await db.query(`insert into public.ask_oauth_state(proof_hash,view,expires_at)
      values($1,'mine',now()-interval '1 second')`, [expired])
    await db.exec('set role service_role')
    expect(await consume(expired)).toEqual([])
    await expect(db.query(`insert into public.ask_oauth_state(proof_hash,view)
      values($1,'invalid')`, [digest('bad-view')])).rejects.toMatchObject({code:'23514'})
    await expect(db.query(`insert into public.ask_oauth_state(proof_hash,view)
      values('invalid','mine')`)).rejects.toMatchObject({code:'23514'})
  })

  it('permits session issue and revocation but not a caller-supplied expiry or updates', async () => {
    const token = digest('session')
    const owner = digest('owner')
    await db.exec('set role service_role')
    for (const table of ['ask_oauth_state','homepage_ask_session']) {
      const access = await db.query(`select has_column_privilege($1,'expires_at','INSERT') as sets_expiry,
        has_any_column_privilege($1,'UPDATE') as can_update`, ['public.'+table])
      expect(access.rows).toEqual([{sets_expiry:false,can_update:false}])
    }
    const created = await db.query(`insert into public.homepage_ask_session(token_hash,owner_key)
      values($1,$2) returning expires_at=now()+interval '24 hours' as one_day`, [token,owner])
    expect(created.rows).toEqual([{one_day:true}])
    const revoked = await db.query('delete from public.homepage_ask_session where token_hash=$1 returning owner_key', [token])
    expect(revoked.rows).toEqual([{owner_key:owner}])
  })
})

