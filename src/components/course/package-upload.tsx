'use client'

import { usePanelRefresh } from './course-panel'
import { useState, type ChangeEvent } from 'react'
import { useRouter } from 'next/navigation'
import { PACKAGE_BYTE_LIMIT, parseCoursePackage } from '@/lib/course-package'

export function PackageUpload({classId, weekId}: {classId:string; weekId:string}) {
  const refresh=usePanelRefresh()
  const router = useRouter()
  const [files,setFiles] = useState<File[]>([])
  const [message,setMessage] = useState('')
  const [busy,setBusy] = useState(false)
  function choose(event: ChangeEvent<HTMLInputElement>) {
    setFiles(Array.from(event.target.files ?? []))
    setMessage('')
    event.target.value = ''
  }
  async function upload() {
    setBusy(true)
    try {
      const manifests = files.filter(f => f.name === 'data.json')
      if (manifests.length !== 1) throw new Error('data.json이 하나 들어 있는 회차 폴더를 선택해 주세요.')
      const manifest = manifests[0]
      if (manifest.size > PACKAGE_BYTE_LIMIT) throw new Error('문항 데이터는 4MB까지 등록할 수 있습니다.')
      const { figures } = parseCoursePackage(JSON.parse(await manifest.text()))
      const figurePaths = new Set(figures)
      const root = manifest.webkitRelativePath.slice(0,-manifest.name.length)
      const body = new FormData()
      body.set('manifest',manifest)
      let bytes = manifest.size
      for (const file of files.filter(f => f.name.endsWith('.svg') && f.webkitRelativePath.startsWith(root))) {
        const path = file.webkitRelativePath.slice(root.length)
        // Reference images and page previews are optional. Only send figures used by layout.
        if (!path || !figurePaths.has(path)) continue
        bytes += file.size
        body.set('asset:'+path,file)
      }
      if (bytes > PACKAGE_BYTE_LIMIT) throw new Error('문항 데이터와 도표의 합계는 4MB까지 등록할 수 있습니다.')
      const response = await fetch('/api/course/packages/'+classId+'/'+weekId,{method:'POST',body})
      const result = await response.json()
      if (!response.ok) throw new Error(result.error || '등록에 실패했습니다.')
      setMessage(result.message)
      setFiles([])
      if (refresh) refresh()
      else router.refresh()
    } catch (error) {
      setMessage(error instanceof Error ? error.message : '파일을 읽지 못했습니다.')
    } finally { setBusy(false) }
  }
  return <div className="grid gap-2">
    <h3 className="font-semibold">모의고사 패키지 등록</h3>
    <div className="flex flex-wrap gap-3">
      <label className="cursor-pointer underline">회차 폴더 선택<input className="sr-only" type="file" {...{webkitdirectory:''}} onChange={choose} disabled={busy}/></label>
      <label className="cursor-pointer underline">data.json 선택<input className="sr-only" type="file" accept=".json" onChange={choose} disabled={busy}/></label>
    </div>
    {files.length>0 && <p>{files[0].webkitRelativePath.split('/')[0] || files[0].name}</p>}
    <button type="button" disabled={!files.length||busy} className="min-h-11 rounded-xl bg-primary px-4 text-primary-foreground disabled:opacity-50" onClick={upload}>{busy?'등록 중…':'이 주차에 등록하고 응시 열기'}</button>
    <p role="status" className="text-sm">{message}</p>
  </div>
}

