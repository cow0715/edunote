'use client'

import { useState, type FormEvent } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'

export default function CostKeySetup() {
  const [key, setKey] = useState('')
  const [message, setMessage] = useState('')
  const [saving, setSaving] = useState(false)
  async function save(event: FormEvent) {
    event.preventDefault(); setSaving(true); setMessage('')
    try {
      const response = await fetch('/api/admin/costs/local-key', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ key }) })
      const result = await response.json()
      if (!response.ok) throw new Error(result.error)
      setKey(''); setMessage('서버에 저장했습니다. 키는 화면에 다시 표시하지 않습니다.')
    } catch (error) { setMessage(error instanceof Error ? error.message : '저장하지 못했습니다.') }
    finally { setSaving(false) }
  }
  return <main className="mx-auto max-w-lg space-y-4 p-6 text-[var(--share-ink)]"><h1 className="text-[23px] font-bold">Claude 비용 조회 설정</h1><p className="text-sm text-[var(--share-muted)]">로컬 개발 서버의 관리자만 저장할 수 있습니다. 키는 서버의 비공개 환경변수 파일에 저장합니다.</p><form className="space-y-4" onSubmit={save}><label className="grid gap-2 text-sm">Claude 관리자 키<Input type="password" autoComplete="off" required value={key} onChange={event => setKey(event.target.value)} /></label><Button disabled={saving || !key} type="submit">{saving ? '저장 중…' : '서버에 저장'}</Button></form><p role="status">{message}</p></main>
}
