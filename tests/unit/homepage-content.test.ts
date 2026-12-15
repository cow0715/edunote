import { afterEach, expect, it, vi } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import { sample } from '@/app/teacher/sample'
import { GET } from '@/app/teacher/samples/[id]/route'
import { brand } from '@/components/homepage/content'
import { readDraft } from '@/components/homepage/studio/model'
import type { Item } from '@/components/homepage/studio/catalog'

afterEach(() => vi.unstubAllEnvs())

it('starts a new editor without inserting a second sample site', async () => {
  const db = {
    from: (table: string) => ({select: () => table === 'homepage_editor'
      ? {maybeSingle: async () => ({data: {auth_id: 'editor'}})}
      : {data: []}}),
    rpc: async () => ({data: []}),
  } as unknown as SupabaseClient
  const draft = await readDraft(db, 'editor')
  expect(draft.doc).toEqual({brand, channel: '', phones: '', blocks: []})
  expect(draft.revision).toBeNull()
})

it('keeps the current downloadable timetable in sync with every academy and class', async () => {
  vi.stubEnv('NODE_ENV', 'development')
  const id = 'sample-schedule'
  const response = await GET(new Request('http://localhost/teacher/samples/' + id), {
    params: Promise.resolve({id}),
  })
  expect(response.headers.get('content-type')).toContain('text/csv')
  expect(response.headers.get('content-disposition')).toContain('attachment')
  const lines = (await response.text()).trim().split('\r\n').slice(1)
  const items: Item[] = sample.blocks
  const classes = items.filter(item => item.section === 'schedule')
  expect(lines).toHaveLength(classes.length)
  for (const {fields, title} of classes) {
    const school = items.find(item => item.id === fields?.academy)
    const columns = [school?.fields?.area, school?.title, title, fields?.day, fields?.time, fields?.start, fields?.status]
    expect(lines).toContain(['가상 일정', ...columns].map(value => '"' + value + '"').join(','))
  }
})
