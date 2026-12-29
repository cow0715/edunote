import { ActionControl } from '@/components/ui/interaction'
import { siteOnly } from './audience'
import type { DemoControls } from './demo-types'
import { useEffect, useState } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { block, hydrate, imageBucket, isFile, isAsset, loadImages, type Document, type Images } from './model'

type Version = { published_at: string; body: Document }
export function Versions({ db, demo, restore }: { db: SupabaseClient | null; demo?: DemoControls; restore: (version: Document) => void }) {
  const [saved,setRows] = useState<Version[]>()
  const rows = demo?.history ?? saved
  const [error,setError] = useState('')
  useEffect(() => {
    let active = true
    async function load() {
      if (!db) return
      const [live,older] = await Promise.all([
        db.from('homepage_document').select('published_at:updated_at,body').eq('kind','public'),
        db.from('homepage_history').select('published_at,body').order('id',{ascending:false}).limit(5),
      ])
      if (live.error || older.error) throw new Error()
      if (active) setRows([...(live.data || []), ...(older.data || [])])
    }
    load().catch(() => { if (active) setError('공개 기록을 불러오지 못했습니다. 창을 닫고 다시 시도해 주세요.') })
    return () => { active = false }
  },[db])
  return <>
    <small>홈페이지 초안만 복원됩니다. 게시판 글은 그대로 유지됩니다.</small>
    {error || (!rows ? '기록 확인 중…' : !rows.length ? '아직 공개한 기록이 없습니다.' : rows.map((row,i) => {
      const version = siteOnly(hydrate(row.body))
      return <ActionControl className="hp-version" key={i} onClick={() => restore(version)}>
        <strong>{i ? i+'회 전' : '현재 공개본'} · {new Date(row.published_at).toLocaleString('ko-KR',{ timeZone:'Asia/Seoul' })}</strong>
        <small>{version.blocks.length}개 항목 · {version.blocks.map(b => b.title || b.alt || b.text).filter(Boolean).join(' / ').slice(0,60)}</small>
        <span>초안으로 불러오기</span>
      </ActionControl>
    }))}
  </>
}

const size = 8
export function Library({ db, demo, images, choose }: { db: SupabaseClient | null; demo?: DemoControls; images: Images; choose: (id: string, src: string) => void }) {
  const [page,setPage] = useState(0)
  const [loadedRows,setRows] = useState<Images>()
  const local = Object.entries(images)
  const rows = demo ? Object.fromEntries(local.slice(page*size, (page+1)*size)) : loadedRows
  const [more,setNext] = useState(false)
  const next = demo ? local.length>(page+1)*size : more
  const [error,setError] = useState('')
  useEffect(() => {
    let active = true
    async function load() {
      if (!db) return
      const opts = { limit:size+1, offset:page*size, sortBy:{column:'created_at',order:'desc'} }
      const [files,legacy] = await Promise.all([
        db.storage.from(imageBucket).list('',opts),
        db.from('homepage_media').select('id').order('created_at',{ascending:false}).range(page*size,page*size+size),
      ])
      if (files.error || legacy.error) throw new Error()
      const ids = [...files.data.slice(0,size).map(f => f.name).filter(isFile), ...legacy.data.slice(0,size).map(f => f.id).filter(isAsset)]
      const blocks = ids.filter(id => !images[id]).map(id => block(id,'','',id))
      const loaded = await loadImages(db,{brand:'',channel:'',phones:'',blocks})
      if (active) {
        setRows(Object.fromEntries(ids.map(id => [id,images[id] || loaded[id]])))
        setNext(files.data.length>size || legacy.data.length>size)
      }
    }
    load().catch(() => { if (active) setError('보관함을 불러오지 못했습니다. 다시 열어 주세요.') })
    return () => { active = false }
  },[db,page,images])
  function move(to: number) {
    setRows(undefined)
    setError('')
    setPage(to)
  }
  return <>
    {error || (!rows ? '사진 불러오는 중…' : !Object.keys(rows).length ? '저장된 사진이 없습니다.' :
      <div className="hp-library">{Object.entries(rows).map(([id,src],i) =>
        <ActionControl key={id} onClick={() => choose(id,src)}>
          {/* eslint-disable-next-line @next/next/no-img-element -- private in-memory thumbnails */}
          <img data-image={id} src={src} alt={(i+1)+'번 사진 사용'} />
        </ActionControl>)}</div>)}
    <div className="hp-row">
      <ActionControl disabled={!page} onClick={() => move(page-1)}>이전</ActionControl>{page+1}
      <ActionControl disabled={!next || !rows} onClick={() => move(page+1)}>다음</ActionControl>
    </div>
  </>
}
