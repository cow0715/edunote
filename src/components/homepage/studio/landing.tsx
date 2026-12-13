'use client'

import { useState } from 'react'
import { createPortal } from 'react-dom'
import { Site, type Editing } from './site'
import type { Document, Images } from './model'
import './studio.css'

// A real viewport keeps media queries, sticky navigation and font metrics
// independent of the dashboard. No draft content goes into HTML strings.
const frame = '<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/homepage-view/site.css"><link rel="stylesheet" href="/homepage-view/edit.css"></head><body></body></html>'

export function Landing({ doc, images, editing, mobile, review }: {
  doc: Document; images: Images; editing?: Editing; mobile?: boolean; review?: boolean
}) {
  const [host, setHost] = useState<HTMLElement | null>(null)
  return <>
    <iframe className={'hp-canvas' + (mobile ? ' narrow' : '')} title="홈페이지 화면" srcDoc={frame}
      onLoad={e => setHost(e.currentTarget.contentDocument?.body ?? null)} />
    {host && createPortal(<div onClick={e => {
      const anchor = (e.target as Element).closest('a')
      const hash = anchor?.getAttribute('href')
      if (hash?.startsWith('#')) {
        e.preventDefault()
        host.ownerDocument.getElementById(hash.slice(1))?.scrollIntoView()
      }
    }}>
      <Site doc={doc} images={images} failed={false} editing={editing} />
      {review && <p>강사 검토용 · 기본 교재 이미지와 일정, 연락처는 예시입니다.</p>}
    </div>, host)}
  </>
}
