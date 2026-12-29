'use client'
import { ActionControl, AlertMessage } from '@/components/ui/interaction'

import { Suspense, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import Link from 'next/link'
import { Button } from '@/components/ui/button'
import { kakaoButton, KakaoSymbol } from '@/components/course/kakao-button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { toast } from '@/components/ui/feedback'
import { runWithLoading } from '@/lib/async-ui'

function Notice({message}:{message:string}){
  const params=useSearchParams()
  const status=params.get('staff')
  const detail=message||(status==='duplicate'?'이미 연결된 계정이에요. 기존 로그인으로 접속해 주세요.':
    status==='denied'?'연결된 강사 계정이 없어요. 조교는 이메일로 로그인해 주세요.':
    status||params.get('login')==='retry'?'로그인을 완료하지 못했어요. 다시 시도해 주세요.':'')
  return detail?<AlertMessage className="mb-4 text-sm text-destructive">{detail}</AlertMessage>:null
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
    <main className="mx-auto flex min-h-dvh w-full max-w-[448px] flex-col justify-center break-keep px-4 py-10 text-foreground">
      <div className="rounded-panel bg-card px-5 py-7 sm:p-8">
      <header className="mb-7">
        <p className="mb-2 text-sm font-semibold text-muted-foreground">추지혜영어 · 수업 관리</p>
        <h1 className="text-[26px] font-bold tracking-tight">{link?'강사 계정 연결':'강사·조교 로그인'}</h1>
        {link&&<p className="mt-2 text-sm leading-6 text-muted-foreground">기존 강사 계정을 확인한 뒤 본인 카카오계정으로 로그인해 주세요.</p>}
      </header>
      <section aria-busy={loading}>
          {!link&&<>
            <ActionControl type="button" disabled={loading} className={kakaoButton} onClick={()=>kakao(false)}><KakaoSymbol/>강사 카카오 로그인</ActionControl>
            <div className="my-5 flex items-center gap-3 text-sm font-medium text-muted-foreground before:h-px before:flex-1 before:bg-border after:h-px after:flex-1 after:bg-border">강사·조교 이메일 로그인</div>
          </>}
          <LoginNotice message={message}/>
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="email">이메일</Label>
              <Input className="min-h-12 text-base" disabled={loading}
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
              <Input className="min-h-12 text-base" disabled={loading}
                id="password"
                type="password" autoComplete="current-password"
                value={form.password}
                onChange={(e) => setForm({ ...form, password: e.target.value })}
                required
              />
            </div>
            <Button type="submit" variant="action" className="min-h-13 w-full rounded-2xl text-base font-semibold" disabled={loading}>
              {loading ? '확인 중…' : link?'확인 후 카카오 연결':'이메일로 로그인'}
            </Button>
          </form>
          <ActionControl type="button" disabled={loading} className="mt-3 min-h-12 w-full text-sm font-semibold text-[var(--share-blue-deep)]" onClick={()=>{setMessage('');setLink(!link)}}>{link?'로그인으로 돌아가기':'처음이신가요? 강사 계정에 카카오 연결'}</ActionControl>
          {!link&&<Link href="/course" className="flex min-h-11 items-center justify-center text-sm text-muted-foreground underline">학생 로그인</Link>}
          {!link&&<p className="mt-4 text-center text-sm text-muted-foreground">
            계정이 없나요?{' '}
            <Link href="/signup" className="text-[var(--share-blue-deep)] underline">
              회원가입
            </Link>
          </p>}
        </section>
    </div>
    </main>
  )
}
