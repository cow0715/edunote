'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { toast } from 'sonner'
import { runWithLoading } from '@/lib/async-ui'

export default function LoginPage() {
  const router = useRouter()
  const [loading, setLoading] = useState(false)
  const [form, setForm] = useState({ email: '', password: '' })

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    await runWithLoading(setLoading, async () => {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      })
      const data = await res.json()

      if (!res.ok) {
        toast.error(data.error || '로그인에 실패했습니다')
        return
      }

      router.push('/dashboard')
      router.refresh()
      // 기존엔 catch 가 없어 네트워크 오류가 조용히 unhandled rejection 으로 흘렀다 — 이제 toast 로 알린다
    }, () => toast.error('로그인 중 오류가 발생했습니다'))
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-gradient-to-b from-[var(--legacy-wash)] to-white px-4">
      <Card className="w-full max-w-sm border-0 shadow-[0px_10px_40px_rgba(0,75,198,0.03)]">
        <CardHeader className="text-center">
          <CardTitle className="text-2xl text-[var(--legacy-ink)]">로그인</CardTitle>
          <CardDescription className="text-[var(--legacy-muted)]">EduNote 강사 관리 서비스</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="email">이메일</Label>
              <Input
                id="email"
                type="email"
                placeholder="teacher@example.com"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                required
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="password">비밀번호</Label>
              <Input
                id="password"
                type="password"
                value={form.password}
                onChange={(e) => setForm({ ...form, password: e.target.value })}
                required
              />
            </div>
            <Button type="submit" className="w-full bg-[#2463EB] hover:bg-[#1d4ed8]" disabled={loading}>
              {loading ? '로그인 중...' : '로그인'}
            </Button>
          </form>
          <Link href="/course" className="mt-4 block text-center font-bold text-[var(--legacy-blue)]">학생·조교 카카오 로그인</Link>
          <p className="mt-4 text-center text-sm text-[var(--legacy-muted)]">
            계정이 없나요?{' '}
            <Link href="/signup" className="text-[var(--legacy-blue)] underline">
              회원가입
            </Link>
          </p>
        </CardContent>
      </Card>
    </div>
  )
}
