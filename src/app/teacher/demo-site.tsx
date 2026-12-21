'use client'

import '../../../public/homepage-view/site.css'
import { useEffect, useState } from 'react'
import { Site, type AskStatus } from '@/components/homepage/studio/site'
import { demoAnswers } from '@/components/homepage/studio/demo-types'
import { artwork, downloadDemo, initial, loadDemo, updates } from './demo-store'

export function DemoSite({ askStatus }: { askStatus: AskStatus }) {
  const [data, setData] = useState(initial)
  const [error, setError] = useState(false)
  useEffect(() => {
    let active = true
    function refresh() {
      loadDemo().then(next => {
        if (active) { setData(next); setError(false) }
      }).catch(() => { if (active) setError(true) })
    }
    const channel = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel(updates)
    channel?.addEventListener('message', refresh)
    window.addEventListener('focus', refresh)
    refresh()
    return () => {
      active = false
      channel?.close()
      window.removeEventListener('focus', refresh)
    }
  }, [])
  return <>
    {error && <p role="status">이 브라우저의 저장 내용을 불러올 수 없어 기본 시안을 표시합니다.</p>}
    <Site doc={data.history[0].body} images={{ ...artwork, ...data.images }} failed={false}
      answers={demoAnswers(data.questions)} askBase="" askStatus={askStatus} download={downloadDemo} example />
  </>
}
