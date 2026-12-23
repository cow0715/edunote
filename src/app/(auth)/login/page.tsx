'use client'

import { Suspense, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import Link from 'next/link'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { toast } from 'sonner'
import { runWithLoading } from '@/lib/async-ui'

function Notice({message}:{message:string}){
  const params=useSearchParams()
  const status=params.get('staff')
  const detail=message||(status==='duplicate'?'이미 연결된 계정이에요. 기존 로그인으로 접속해 주세요.':
    status==='denied'?'연결된 강사 계정이 없어요. 조교는 이메일로 로그인해 주세요.':
    status||params.get('login')==='retry'?'로그인을 완료하지 못했어요. 다시 시도해 주세요.':'')
  return detail?<p role="alert" className="mb-4 text-sm text-red-700">{detail}</p>:null
}
function LoginNotice({message}:{message:string}){
  return <Suspense fallback={null}><Notice message={message}/></Suspense>
}

export default function LoginPage() {
  const router = useRouter()
  const [link,setLink]=useState(false)
  const [message,setMessage]=useState('')
  const [loading, setLoading] = useState(false)
  const [form, setForm] = useState({ email: '', password: '' })

  async function kakao(connect:boolean){
    setMessage('')
    await runWithLoading(setLoading,async()=>{
      const res=await fetch('/api/auth/staff',{method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify(connect?{mode:'link',...form}:{mode:'staff'})})
      const data=await res.json()
      if(!res.ok){setMessage(data.error);return}
      window.location.assign(data.url)
    },()=>setMessage('연결하지 못했어요. 다시 시도해 주세요.'))
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if(link)return kakao(true)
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

      router.push(data.assistant?'/course/manage?role=assistant':'/dashboard')
      router.refresh()
      // 기존엔 catch 가 없어 네트워크 오류가 조용히 unhandled rejection 으로 흘렀다 — 이제 toast 로 알린다
    }, () => toast.error('로그인 중 오류가 발생했습니다'))
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-gradient-to-b from-[var(--legacy-wash)] to-white px-4">
      <Card className="w-full max-w-sm border-0 shadow-[0px_10px_40px_rgba(0,75,198,0.03)]">
        <CardHeader className="text-center">
          <CardTitle className="text-2xl text-[var(--legacy-ink)]">{link?'강사 계정 연결':'강사·조교 로그인'}</CardTitle>
          <CardDescription className="text-[var(--legacy-muted)]">{link?'기존 강사 계정을 확인한 뒤 본인 카카오계정으로 로그인해 주세요.':'추지혜영어 · 수업 관리'}</CardDescription>
        </CardHeader>
        <CardContent>
          {!link&&<>
            <Button type="button" disabled={loading} className="w-full min-h-12 bg-[#FEE500] text-black hover:bg-[#f4dc00]" onClick={()=>kakao(false)}>강사 카카오 로그인</Button>
            <div className="my-5 text-center text-sm text-[var(--legacy-muted)]">강사·조교 이메일 로그인</div>
          </>}
          <LoginNotice message={message}/>
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="email">이메일</Label>
              <Input
                id="email"
                type="email"
                autoComplete="username"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                required
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="password">비밀번호</Label>
              <Input
                id="password"
                type="password" autoComplete="current-password"
                value={form.password}
                onChange={(e) => setForm({ ...form, password: e.target.value })}
                required
              />
            </div>
            <Button type="submit" className="w-full bg-[#2463EB] hover:bg-[#1d4ed8]" disabled={loading}>
              {loading ? '확인 중…' : link?'확인 후 카카오 연결':'이메일로 로그인'}
            </Button>
          </form>
          <button type="button" disabled={loading} className="mt-3 min-h-12 w-full text-sm font-semibold text-[var(--legacy-blue)]" onClick={()=>{setMessage('');setLink(!link)}}>{link?'로그인으로 돌아가기':'처음이신가요? 강사 계정에 카카오 연결'}</button>
          {!link&&<Link href="/course" className="block text-center text-sm text-[var(--legacy-muted)] underline">학생 로그인</Link>}
          {!link&&<p className="mt-4 text-center text-sm text-[var(--legacy-muted)]">
            계정이 없나요?{' '}
            <Link href="/signup" className="text-[var(--legacy-blue)] underline">
              회원가입
            </Link>
          </p>}
        </CardContent>
      </Card>
    </div>
  )
}
