'use client'

import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { demoAnswers, type DemoControls } from './demo-types'
import { readAskStatus } from './ask-status'
import { Site, type AskStatus } from './site'
import type { Document, Images } from './model'
import './studio.css'

// A real viewport keeps media queries, sticky navigation and font metrics
// independent of the dashboard. No draft content goes into HTML strings.
const frame = '<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>body{margin:0}</style><link rel="stylesheet" href="/homepage-view/site.css"></head><body></body></html>'

export function Landing({ doc, images, mobile, demo, download }: {
  doc: Document; images: Images; mobile?: boolean; demo?: DemoControls; download?: DemoControls['download']
}) {
  const [host, setHost] = useState<HTMLElement | null>(null)
  const [askStatus, setAskStatus] = useState<AskStatus>('offline')
  useEffect(() => {
    let active = true
    void readAskStatus().then(status => { if (active) setAskStatus(status) })
    return () => { active = false }
  }, [])
  return <>
    <iframe className={'hp-canvas' + (mobile ? ' narrow' : '')} title="홈페이지 화면" srcDoc={frame}
      onLoad={e => setHost(e.currentTarget.contentDocument?.body ?? null)} />
    {host && createPortal(<div onClick={e => {
      const anchor = (e.target as Element).closest('a')
      const hash = anchor?.getAttribute('href')
      if (hash?.startsWith('#')) {
        e.preventDefault()
        host.ownerDocument.getElementById(hash.slice(1))?.scrollIntoView()
      } else if (anchor) {
        anchor.target = '_blank'
        anchor.rel = 'noopener noreferrer'
      }
    }}>
      <Site doc={doc} images={images} failed={false} example={!!demo}
        askBase="" askStatus={askStatus} answers={demo && demoAnswers(demo.questions)} download={download ?? demo?.download} />
    </div>, host)}
  </>
}
