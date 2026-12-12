import { describe, expect, it, vi } from 'vitest'
import { configuration, dbEnvironment, projectRef, checkSchema, checkDevelopmentAccess, listFiles } from '../../scripts/copy-production-to-dev.mjs'

const sourceRef = 'sourceproject'
const targetRef = 'devproject'
const env = {
  COPY_PROD_URL: `https://${sourceRef}.supabase.co`,
  COPY_PROD_SERVICE_ROLE_KEY: 'source-secret',
  COPY_PROD_DB_URL: `postgresql://postgres:dummy@db.${sourceRef}.supabase.co:5432/postgres`,
  COPY_DEV_PROJECT_REF: targetRef,
  COPY_DEV_DB_URL: `postgresql://postgres:dummy@db.${targetRef}.supabase.co:5432/postgres`,
}
const local = { NEXT_PUBLIC_SUPABASE_URL: `https://${targetRef}.supabase.co`, SUPABASE_SERVICE_ROLE_KEY: 'target-secret' }

describe('production copy destination protection', () => {
  it('blocks real-data copies when anonymous tables or definer RPCs are still accessible', () => {
    expect(() => checkDevelopmentAccess({ anonTables: 0, anonFunctions: 0 })).not.toThrow()
    expect(() => checkDevelopmentAccess({ anonTables: 1, anonFunctions: 0 })).toThrow('익명')
    expect(() => checkDevelopmentAccess({ anonTables: 0, anonFunctions: 1 })).toThrow('익명')
  })

  it('binds destination to the local development project and forces production SQL read-only', () => {
    const config = configuration(env, local)
    expect(config.sourceDb.PGOPTIONS).toContain('default_transaction_read_only=on')
    expect(config.sourceDb.PGHOST).toBe(`db.${sourceRef}.supabase.co`)
    expect(config.targetDb.PGHOST).toBe(`db.${targetRef}.supabase.co`)
    expect(config.targetKey).toBe('target-secret')
    expect(config.sourceKey).toBe('source-secret')
  })

  it('rejects source/destination swaps and an explicit target ref mismatch', () => {
    expect(() => configuration(env, { ...local, NEXT_PUBLIC_SUPABASE_URL: env.COPY_PROD_URL })).toThrow('같습니다')
    expect(() => configuration({ ...env, COPY_DEV_PROJECT_REF: sourceRef }, local)).toThrow('다릅니다')
    expect(() => configuration({ ...env, COPY_DEV_DB_URL: env.COPY_PROD_DB_URL }, local)).toThrow('일치하지')
  })

  it.each([
    `postgresql://postgres:dummy@db.${sourceRef}.supabase.co/postgres?options=-cdefault_transaction_read_only=off`,
    `postgresql://postgres.${targetRef}:dummy@aws-0-ap.pooler.supabase.com:6543/postgres`,
    `postgresql://postgres.${sourceRef}:dummy@aws-0-ap.pooler.supabase.com:5432/postgres`,
    `postgresql://postgres:dummy@evil.example/postgres`,
  ])('rejects ambiguous or unsafe DB URL %s', (url) => {
    expect(() => dbEnvironment(url, targetRef, false)).toThrow()
  })

  it('supports session pooler and encoded passwords without command-line credentials', () => {
    const result = dbEnvironment(`postgresql://postgres.${targetRef}:p%40ss%23word@aws-0-ap.pooler.supabase.com:5432/postgres`, targetRef, false)
    expect(result.PGPASSWORD).toBe('p@ss#word')
    expect(result.PGUSER).toBe(`postgres.${targetRef}`)
    expect(result.PGSSLMODE).toBe('require')
    expect(result.PGHOSTADDR).toBe('')
    expect(result.PGSERVICE).toBe('')
  })

  it.each(['http://devproject.supabase.co', 'https://devproject.supabase.co.evil.example', 'https://devproject.supabase.co/path', 'https://devproject.supabase.co?x=1'])('rejects unsafe project URL %s', (url) => {
    expect(() => projectRef(url)).toThrow()
  })

  it('allows development-only nullable/defaulted columns but blocks missing or incompatible source columns', () => {
    const table = { schema: 'public', name: 'student', columns: [{ name: 'id', type: 'uuid' }] }
    expect(() => checkSchema([table], [{ ...table, columns: [...table.columns, { name: 'new_feature', type: 'text' }] }])).not.toThrow()
    expect(() => checkSchema([table], [])).toThrow('스키마')
    expect(() => checkSchema([table], [{ ...table, columns: [{ name: 'id', type: 'text' }] }])).toThrow('스키마')
  })
})

describe('storage copy inventory', () => {
  it('includes files after the first 1000 objects, nested folders and zero-byte objects', async () => {
    const first = Array.from({ length: 999 }, (_, i) => ({ name: `file-${i}`, id: `id-${i}`, metadata: { size: 0 } }))
    const list = vi.fn(async (prefix: string, options: { offset: number }) => {
      if (prefix === 'folder') return { data: [{ name: 'nested.pdf', id: 'nested', metadata: { size: 42 } }], error: null }
      if (options.offset === 0) return { data: [...first, { name: 'folder', id: null, metadata: null }], error: null }
      return { data: [{ name: 'last.pdf', id: 'last', metadata: { size: 12 } }], error: null }
    })
    const from = vi.fn(() => ({ list }))
    const files = await listFiles({ storage: { from } }, 'photos')
    expect(files).toHaveLength(1001)
    expect(files.map((f: { name: string }) => f.name)).toContain('folder/nested.pdf')
    expect(files.at(-1)?.name).toBe('last.pdf')
    expect(list).toHaveBeenCalledWith('', expect.objectContaining({ offset: 1000 }))
    expect(from).toHaveBeenCalledWith('photos')
  })

  it('fails instead of treating an unreadable bucket as empty, without leaking provider details', async () => {
    const client = { storage: { from: () => ({ list: async () => ({ data: null, error: { message: 'secret-provider-details' } }) }) } }
    await expect(listFiles(client, 'private')).rejects.toThrow('파일 목록')
    await expect(listFiles(client, 'private')).rejects.not.toThrow('secret-provider-details')
  })
})
