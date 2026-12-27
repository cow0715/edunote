import { expect, it } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import { brand } from '@/components/homepage/content'
import { readDraft } from '@/components/homepage/studio/model'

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
