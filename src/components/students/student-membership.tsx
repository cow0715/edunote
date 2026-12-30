'use client'

import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import type { Member } from '@/lib/notice-center'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { AlertMessage } from '@/components/ui/interaction'
import { toast } from '@/components/ui/feedback'

export function StudentMembership({ member }: { member: Member }) {
  const membership = member.membership
  if (!membership || !member.classIds.length) return null
  // Close a stale confirmation if a background refresh changes the target.
  return <MembershipDialog key={[member.id, membership.id, member.linked, membership.inviteExpires].join(':')}
    member={member} membership={membership} />
}

function MembershipDialog({ member, membership }: { member: Member; membership: NonNullable<Member['membership']> }) {
  const client = useQueryClient()
  const [open, setOpen] = useState(false)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const label = member.linked ? '계정 연결 해제' : '미사용 초대 해제'

  async function revoke() {
    if (pending) return
    setPending(true)
    setError('')
    try {
      const { courseAction } = await import('@/app/course/actions')
      const form = new FormData()
      form.set('op', 'revoke')
      form.set('classId', member.classIds[0])
      form.set('studentId', member.id)
      form.set('membership', membership.id)
      form.set('kind', member.linked ? 'linked' : 'invite')
      if (membership.inviteExpires) form.set('inviteExpires', membership.inviteExpires)
      const result = await courseAction({ ok: false, message: '' }, form)
      if (result.ok) {
        toast.success(result.message)
        setOpen(false)
      } else setError(result.message)
    } catch {
      setError('처리 결과를 확인하지 못했어요. 가입 상태를 다시 확인해 주세요.')
    } finally {
      setPending(false)
      void client.invalidateQueries({ queryKey: ['students', 'accounts'] })
      void client.invalidateQueries({ queryKey: ['students', 'new-invite', member.id] })
    }
  }

  return <Dialog open={open} onOpenChange={next => {
    if (!pending) { setOpen(next); setError('') }
  }}>
    <DialogTrigger asChild>
      <Button type="button" variant="ghost" size="sm" className="min-h-11 px-2 text-muted-foreground"
        aria-label={member.name + ' ' + label}>{label}</Button>
    </DialogTrigger>
    <DialogContent showCloseButton={false} className="sm:max-w-sm">
      <DialogTitle className="text-xl leading-snug wrap-anywhere">
        {member.name} 학생의 {member.linked ? '카카오 계정 연결을' : '미사용 초대를'} 해제할까요?
      </DialogTitle>
      <DialogDescription className="leading-6">
        {member.linked
          ? '수강 중인 모든 반에서 이 계정의 연결이 해제돼요. 학생이 다시 이용하려면 계정을 연결해야 해요.'
          : '기존 학생 초대 링크로는 가입할 수 없어요. 반별 출석 QR은 그대로 사용할 수 있어요.'}
        {' '}수강 명단과 학습 기록은 유지돼요.
      </DialogDescription>
      {error && <AlertMessage>{error}</AlertMessage>}
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="secondary" className="min-h-12 flex-1" disabled={pending} onClick={() => setOpen(false)}>취소</Button>
        <Button type="button" variant="destructive" className="min-h-12 flex-auto" disabled={pending} onClick={revoke}>
          {pending ? '해제 중…' : label}
        </Button>
      </div>
    </DialogContent>
  </Dialog>
}
