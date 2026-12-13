'use client'

import { useEffect, useState } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { loadImages, readDraft, type Images, type Snapshot } from './model'
import { Editor } from './editor'

export function Workspace({ db, defaults, review }: { db: SupabaseClient; defaults: Images; review?: boolean }) {
  const [loaded, setLoaded] = useState<{ initial: Snapshot; assets: Images }>()
  const [error, setError] = useState('')
  useEffect(() => {
    let active = true
    async function run() {
      const initial = await readDraft(db)
      const assets = { ...defaults, ...await loadImages(db, initial.doc) }
      if (active) setLoaded({ initial, assets })
    }
    run().catch(e => { if (active) setError(e.message) })
    return () => { active = false }
  }, [db, defaults])
  return loaded ? <Editor db={db} {...loaded} review={review} /> : <p role="status">{error || '홈페이지 불러오는 중…'}</p>
}

