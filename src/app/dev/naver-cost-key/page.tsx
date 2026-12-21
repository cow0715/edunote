'use client'
import { useState, type FormEvent } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'

export default function NaverCostKeySetup() {
  const [access, setAccess] = useState('')
  const [secret, setSecret] = useState('')
  const [message, setMessage] = useState('')
  const [saving, setSaving] = useState(false)
  async function save(event: FormEvent) {
    event.preventDefault(); setSaving(true)
    try {
      const response = await fetch('/api/admin/costs/local-key', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ provider: 'naver', access, secret }) })
      const result = await response.json()
      if (!response.ok) throw new Error(result.error)
      setAccess(''); setSecret(''); setMessage('서버에 저장했습니다. 키는 화면에 다시 표시하지 않습니다.')
    } catch (error) { setMessage(error instanceof Error ? error.message : '저장하지 못했습니다.') }
    finally { setSaving(false) }
  }
  return <main className="mx-auto max-w-lg space-y-4 p-6"><h1 className="text-[23px] font-bold">네이버 비용 조회 설정</h1><form className="space-y-4" onSubmit={save}><label className="grid gap-2 text-sm">Access Key<Input type="password" autoComplete="off" required value={access} onChange={event => setAccess(event.target.value)} /></label><label className="grid gap-2 text-sm">Secret Key<Input type="password" autoComplete="off" required value={secret} onChange={event => setSecret(event.target.value)} /></label><Button type="submit" disabled={saving || !access || !secret}>서버에 저장</Button></form><p role="status">{message}</p></main>
}
