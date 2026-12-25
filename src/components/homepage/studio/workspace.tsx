'use client'

import { useEffect, useState } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { loadImages, readDraft, type Images, type Snapshot } from './model'
import { Editor } from './editor'
import type { ClassOption } from './audience'

async function classOptions(db: SupabaseClient, authId: string) {
  const teacher = await db.from('teacher').select('id').eq('auth_id', authId).eq('approval_status','approved').single()
  if (teacher.error || !teacher.data) throw new Error()
  const rows = await db.from('class').select('id,name').eq('teacher_id', teacher.data.id)
    .is('archived_at',null).order('name')
  if (rows.error) throw rows.error
  return { classes: rows.data as ClassOption[] }
}

export function Workspace({ db, defaults,boardOnly=false }: { boardOnly?:boolean; db: SupabaseClient; defaults: Images }) {
  const [loaded, setLoaded] = useState<{ initial: Snapshot; assets: Images; classes: ClassOption[]; classError?: string }>()
  const [error, setError] = useState('')
  useEffect(() => {
    let active = true
    let account: string | undefined
    function lock() {
      if (!active) return
      active = false
      setLoaded(undefined)
      setError('로그인 정보가 변경됐습니다. 새로고침 후 다시 로그인해 주세요.')
    }
    // Drop the entire editor, including private images and unsaved form state, on a session switch.
    const { data } = db.auth.onAuthStateChange((event, session) => {
      const next = session?.user.id
      if (event === 'SIGNED_OUT' || (account && next !== account)) lock()
      else if (next) account = next
    })
    async function run() {
      const { data: { user }, error } = await db.auth.getUser()
      if (!active) return
      if (error || !user || (account && user.id !== account)) return lock()
      account = user.id
      const initial = await readDraft(db, account)
      if (!active) return
      const [images, options] = await Promise.all([
        loadImages(db, { ...initial.doc, blocks: [...initial.doc.blocks, ...(initial.posted ?? [])] }),
        classOptions(db, account).catch(() => ({ classes: [], classError: '반 목록을 불러오지 못했습니다. 새로고침 후 다시 시도해 주세요.' })),
      ])
      if (active) setLoaded({ initial, assets: { ...defaults, ...images }, ...options })
    }
    run().catch(e => { if (active) setError(e.message) })
    return () => {
      active = false
      data.subscription.unsubscribe()
    }
  }, [db, defaults])
  return loaded ? <Editor boardOnly={boardOnly} db={db} {...loaded} /> : <p role="status">{error || '홈페이지 불러오는 중…'}</p>
}
