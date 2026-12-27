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
    event.preventDefault()
    if (saving) return
    setSaving(true)
    setMessage('')
    try {
      const response = await fetch('/api/admin/costs/local-key', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ provider: 'naver', access, secret }) })
      const result = await response.json()
      if (!response.ok) { setMessage(result.error || '저장하지 못했습니다.'); return }
      setAccess(''); setSecret(''); setMessage('서버에 저장했습니다. 키는 화면에 다시 표시하지 않습니다.')
    } catch { setMessage('저장 결과를 확인할 수 없습니다. 서버 연결과 설정을 확인해 주세요.') }
    finally { setSaving(false) }
  }
  return <main className="mx-auto max-w-lg space-y-4 p-6">
    <h1 className="text-[23px] font-bold">네이버 비용 조회 설정</h1>
    <p className="text-sm text-muted-foreground">로컬 개발 서버의 관리자만 저장할 수 있습니다. 키는 서버의 비공개 환경변수 파일에 저장합니다.</p>
    <form className="space-y-4" onSubmit={save}>
      <label className="grid gap-2 text-sm">Access Key
        <Input className="min-h-11" readOnly={saving} type="password" autoComplete="off" required value={access} onChange={event => setAccess(event.target.value)} />
      </label>
      <label className="grid gap-2 text-sm">Secret Key
        <Input className="min-h-11" readOnly={saving} type="password" autoComplete="off" required value={secret} onChange={event => setSecret(event.target.value)} />
      </label>
      <Button className="min-h-11 w-full sm:w-auto" type="submit" disabled={saving || !access || !secret}>{saving ? '저장 중…' : '서버에 저장'}</Button>
    </form>
    <p role="status">{message}</p>
  </main>
}
