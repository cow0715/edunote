'use client'

import { useEffect, useState } from 'react'
import { sampleClasses } from '../sample'
import { Editor } from '@/components/homepage/studio/editor'
import { artwork, controls, initial, loadDemo } from '../demo-store'

export function DemoManager() {
  const [data, setData] = useState<typeof initial>()
  const [epoch, setEpoch] = useState(0)
  const [error, setError] = useState(false)
  useEffect(() => {
    let active = true
    loadDemo().then(next => { if (active) setData(next) })
      .catch(() => { if (active) setError(true) })
    return () => { active = false }
  }, [])
  if (error) return <p role="alert">시안용 저장소를 열 수 없습니다. 브라우저에서 사이트 데이터 저장을 허용해 주세요.</p>
  if (!data) return <p role="status">홈페이지 관리 화면을 여는 중입니다.</p>
  return <div style={{ padding: 'clamp(14px, 2.2vw, 28px)', minHeight: '100dvh', background: 'var(--share-card, #f9fafb)' }}>
    <Editor key={epoch} db={null} classes={sampleClasses} initial={data.draft} assets={{ ...artwork, ...data.images }}
      demo={controls(data, setData, () => setEpoch(value => value + 1))} />
  </div>
}
