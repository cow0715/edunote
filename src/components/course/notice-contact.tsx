'use client'

import {useQuery} from '@tanstack/react-query'
import {useStudents} from '@/hooks/use-students'
import {StudentFormDialog} from '@/components/students/student-form-dialog'
import {Dialog,DialogContent,DialogTitle,DialogDescription} from '@/components/ui/dialog'
import {Button} from '@/components/ui/button'
import {studentAccounts} from './notice-actions'

export function NoticeContact({id,close}:{id:string;close:()=>void}){
  const roster=useStudents()
  const accounts=useQuery({queryKey:['students','accounts'],queryFn:()=>studentAccounts()})
  const student=roster.data?.find(s=>s.id===id)
  if(student)return <StudentFormDialog open editTarget={student} onClose={close} roster={roster.data}
    account={accounts.data?.students.find(m=>m.id===id)}/>
  return <Dialog open onOpenChange={open=>{if(!open)close()}}>
    <DialogContent>
      <DialogTitle>연락처 확인</DialogTitle>
      <DialogDescription>{roster.isLoading?'학생 정보를 불러오는 중입니다.':roster.isError?'명부를 불러오지 못했습니다.':'현재 명부에서 학생을 찾을 수 없습니다.'}</DialogDescription>
      {roster.isError&&<Button onClick={()=>void roster.refetch()}>다시 시도</Button>}
      <Button variant="outline" onClick={close}>이력으로 돌아가기</Button>
    </DialogContent>
  </Dialog>
}
