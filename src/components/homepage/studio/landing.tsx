'use client'

import { postFiles } from './post-media'
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { demoAnswers, type DemoControls } from './demo-types'
import { readAskStatus } from './ask-status'
import { Site, type AskStatus } from './site'
import type { Document, Images } from './model'
import type { Item } from './catalog'
import './studio.css'

// A real viewport keeps media queries, sticky navigation and font metrics
// independent of the dashboard. No draft content goes into HTML strings.
const frame = '<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>body{margin:0}</style><link rel="stylesheet" href="/homepage-view/site.css"></head><body></body></html>'

const pages = 'https://chujihye.pages.dev'

function CloudPreview({ doc, images, mobile, download, askStatus, fallback }: {
  doc: Document; images: Images; mobile?: boolean; download?: DemoControls['download']
  askStatus: AskStatus; fallback: () => void
}) {
  const ref = useRef<HTMLIFrameElement>(null)
  const [loaded, setLoaded] = useState(0)
  const [ready, setReady] = useState(false)
  useEffect(() => {
    if (ready) return
    const timer = setTimeout(fallback, 10000)
    return () => clearTimeout(timer)
  }, [ready, fallback])
  useEffect(() => {
    const child = ref.current?.contentWindow
    if (!child || !loaded) return
    const files = new Map<string, string>()
    const used: Images = {}
    for (const b of doc.blocks as Item[]) {
      for (const {file, filename} of postFiles(b)) files.set(file, filename)
      for (const id of [b.image, ...(b.photos ?? []).map(p => p.image)]) {
        if (id && images[id]?.startsWith('data:image/')) used[id] = images[id]
      }
    }
    const receive = (e: MessageEvent) => {
      if (e.origin !== pages || e.source !== child) return
      if (e.data?.type === 'preview-loaded') setReady(true)
      if (e.data?.type !== 'preview-download') return
      const { id, file } = e.data
      const result = (ok: boolean) => child.postMessage({ type: 'preview-result', id, ok }, pages)
      if (!download || !files.has(file)) return result(false)
      void download(file, files.get(file)!).then(() => result(true), () => result(false))
    }
    window.addEventListener('message', receive)
    child.postMessage({ type: 'preview-document', doc, images: used, askStatus }, pages)
    return () => window.removeEventListener('message', receive)
  }, [doc, images, download, loaded, askStatus])
  return <iframe ref={ref} className={'hp-canvas' + (mobile ? ' narrow' : '')}
    title="홈페이지 화면" src={pages + '/preview'} referrerPolicy="no-referrer"
    onLoad={() => { setReady(false); setLoaded(n => n + 1) }} />
}

export function Landing({ doc, images, mobile, demo, download }: {
  doc: Document; images: Images; mobile?: boolean; demo?: DemoControls; download?: DemoControls['download']
}) {
  const [remote, setRemote] = useState(() => typeof window !== 'undefined' && window.location.origin === 'https://edunote-psi.vercel.app')
  const [host, setHost] = useState<HTMLElement | null>(null)
  const [askStatus, setAskStatus] = useState<AskStatus>('offline')
  useEffect(() => {
    let active = true
    void readAskStatus().then(status => { if (active) setAskStatus(status) })
    return () => { active = false }
  }, [])
  if (remote && !demo) return <CloudPreview doc={doc} images={images} mobile={mobile} download={download}
    askStatus={askStatus} fallback={() => setRemote(false)} />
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
