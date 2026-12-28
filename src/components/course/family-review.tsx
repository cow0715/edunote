'use client'
import { confirmAction } from '@/components/ui/confirm-action'

import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useTransition } from 'react'
import { toast } from '@/components/ui/feedback'
import { Button } from '@/components/ui/button'

export function FamilyReview(){
  const client=useQueryClient()
  const [busy,start]=useTransition()
  const {data,isError,refetch}=useQuery({queryKey:['students','family-review'],refetchInterval:60000,
    queryFn:async()=> (await import('./family-review-actions')).pendingFamilies()})
  if(isError)return <Button variant="outline" onClick={()=>refetch()}>보호자 연결 요청 다시 불러오기</Button>
  if(!data?.length)return null
  return <section className="my-4 rounded-2xl border bg-card p-4 text-sm" aria-busy={busy}>
    <h2 className="font-semibold">보호자 번호 중복 · {data.length}건</h2>
    <p className="mt-1 text-muted-foreground">같은 가족인지 확인해 주세요. 연결하면 보호자가 두 학생의 리포트를 볼 수 있어요.</p>
    {data.map(row=>{
      async function decide(allow:boolean){
        if(allow&&!await confirmAction(row.name+' 학생을 '+row.other+' 학생의 '+row.role+' 계정에 연결할까요?'))return
        start(async()=>{
          try{
            const ok=await (await import('./family-review-actions')).reviewFamily(row.id,allow)
            if(ok)toast.success(allow?'보호자 번호를 연결했어요.':'요청을 닫았어요. 학생 명부에서 올바른 번호를 입력해 주세요.')
            else toast.error('명부와 보호자 연결 상태를 확인해 주세요.')
            await client.invalidateQueries({queryKey:['students']})
          }catch{toast.error('처리 결과를 다시 확인해 주세요.');await refetch()}
        })
      }
      return <div key={row.id} className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t pt-3">
        <div><b>{row.name}</b> · {row.role} 끝번호 {row.last}<p className="text-muted-foreground">기존 학생 {row.other}{!row.canLink&&' · 명부의 번호 또는 관계를 확인해 주세요.'}</p></div>
        <div className="flex gap-2"><Button className="min-h-11" variant="outline" disabled={busy} onClick={()=>decide(false)}>연결 안 함</Button>
        <Button className="min-h-11" disabled={busy||!row.canLink} onClick={()=>decide(true)}>형제자매 연결</Button></div>
      </div>
    })}
  </section>
}
