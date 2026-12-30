'use client'
import { AlertMessage } from '@/components/ui/interaction'
import { confirmAction } from '@/components/ui/confirm-action'
import { NativeSelect } from '@/components/ui/native-select'

import { SchoolField } from './school-field'
import { useEffect, useState } from 'react'
import { useForm, useWatch, Controller } from 'react-hook-form'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import {koreanKakaoMobile} from '@/lib/course-kakao-phone'
import { Student } from '@/lib/types'
import { useCreateStudent, useUpdateStudent, useWithdrawStudent, useStudentEnrollments, useUpdateJoinedAt, useReenrollClassStudent } from '@/hooks/use-students'
import { useClasses } from '@/hooks/use-classes'

const GRADE_OPTIONS = [
  { value: '고1', label: '고1' },
  { value: '고2', label: '고2' },
  { value: '고3', label: '고3' },
]

interface FormValues {
  name: string
  phone: string
  father_phone: string
  mother_phone: string
  school: string
  grade: string
  memo: string
  class_id: string
  joined_at: string
}

interface Props {
  actions?:React.ReactNode
  removeAction?:React.ReactNode
  description?:string
  roster?:Student[]
  onInvite?:(id:string)=>void
  account?: import('@/lib/notice-center').Member
  open: boolean
  onSaved?: (id:string)=>void
  onClose: () => void
  editTarget?: Student
}

export function StudentFormDialog({ onSaved,actions,removeAction,description,roster=[],open, onClose, editTarget, account, onInvite }: Props) {
  const isEdit = !!editTarget
  const createStudent = useCreateStudent()
  const updateStudent = useUpdateStudent()
  const withdrawStudent = useWithdrawStudent()
  const updateJoinedAt = useUpdateJoinedAt()
  const { data: classes = [] } = useClasses()
  const { data: enrollments = [], isLoading:loadingHistory, isError:historyError } = useStudentEnrollments(editTarget?.id)

  const [withdrawDate, setWithdrawDate] = useState(() => new Date().toISOString().slice(0, 10))
  const [withdrawConfirm, setWithdrawConfirm] = useState(false)
  const [editingJoinedAt, setEditingJoinedAt] = useState<Record<string, string>>({})
  const reenrollStudent = useReenrollClassStudent()
  const [reenrollTarget, setReenrollTarget] = useState<string | null>(null)
  const [reenrollDate, setReenrollDate] = useState(() => new Date().toISOString().slice(0, 10))

  const { register, handleSubmit, reset, control, setError, formState: { errors, isDirty:modified } } = useForm<FormValues>()
  const [closing,setClosing]=useState(false)
  const classId = useWatch({ control, name: 'class_id' })
  const canInvite = classes.some(c=>c.id===classId)
  const hasActiveEnrollment = enrollments.some((e) => !e.left_at)

  // 새로 열거나 편집 대상이 갱신되면 이전 학생의 확인 상태를 표시하지 않는다.
  const [previousForm, setPreviousForm] = useState<{ open: boolean; editTarget?: Student } | null>(null)
  if (previousForm?.open !== open || previousForm.editTarget !== editTarget) {
    setPreviousForm({ open, editTarget })
    if (open) {
      const today = new Date().toISOString().slice(0, 10)
      setClosing(false)
      setWithdrawConfirm(false)
      setWithdrawDate(today)
      setEditingJoinedAt({})
      setReenrollTarget(null)
      setReenrollDate(today)
    }
  }

  useEffect(() => {
    if (open) {
      reset(editTarget
        ? {
            name: editTarget.name,
            phone: editTarget.phone ?? '',
            father_phone: editTarget.father_phone ?? '',
            mother_phone: editTarget.mother_phone ?? '',
            school: editTarget.school ?? '',
            grade: editTarget.grade ?? '',
            memo: editTarget.memo ?? '',
            class_id: '',
            joined_at: '',
          }
        : { name: '', phone: '', father_phone: '', mother_phone: '', school: '', grade: '', memo: '', class_id: '', joined_at: new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Seoul'}).format(new Date()) }
      )
    }
  }, [open, editTarget, reset])

  async function onSubmit(values: FormValues,inviteAfter=false) {
    if(isPending||isEdit&&(!modified||changedDate))return
    values.name=values.name.trim()
    const phone=koreanKakaoMobile(values.phone)
    const others=roster.filter(s=>s.id!==editTarget?.id)
    if(phone&&others.some(s=>koreanKakaoMobile(s.phone)===phone)){
      setError('phone',{message:'이미 등록된 학생 번호입니다. 명부를 확인하세요.'},{shouldFocus:true})
      return
    }
    if((!editTarget||editTarget.name!==values.name)&&others.some(s=>s.name.trim()===values.name.trim())&&!await confirmAction('같은 이름의 학생이 있습니다. 다른 학생이 맞나요?'))return
    if (isEdit && editTarget) {
      try{
        await updateStudent.mutateAsync({ id: editTarget.id, ...values })
        onSaved?.(editTarget.id)
      }catch{
        // The mutation displays the error. Keep the unsaved fields available for correction.
        return
      }
    } else {
      try{
        const created=await createStudent.mutateAsync({
          ...values,
          class_id: values.class_id || undefined,
          joined_at: values.class_id ? values.joined_at : undefined,
        })
        if(created?.id)onSaved?.(created.id)
        if(inviteAfter&&canInvite&&values.class_id&&created?.id)onInvite?.(created.id)
      }catch{
        // Errors are displayed by the mutation. Preserve the draft for a retry.
        return
      }
    }
    onClose()
  }

  async function handleWithdraw() {
    if (!editTarget) return
    await withdrawStudent.mutateAsync({ studentId: editTarget.id, left_at: withdrawDate })
    setWithdrawConfirm(false)
    onClose()
  }

  const isPending = createStudent.isPending || updateStudent.isPending || withdrawStudent.isPending || updateJoinedAt.isPending || reenrollStudent.isPending
  const changedDate=enrollments.some(e=>editingJoinedAt[e.class_id]!==undefined&&editingJoinedAt[e.class_id]!==e.joined_at?.slice(0,10))
  const dirty=modified||changedDate
  function close(){
    if(isPending)return
    if(dirty)setClosing(true)
    else onClose()
  }
  const panel='grid-cols-1 [overflow-wrap:anywhere] left-auto right-0 top-0 h-dvh max-w-full translate-x-0 translate-y-0 grid-rows-[auto_minmax(0,1fr)_auto] gap-0 rounded-none border-y-0 border-r-0 p-0 sm:max-w-[480px] [&_[data-slot=dialog-close]]:size-11 [&_[data-slot=dialog-close]]:grid [&_[data-slot=dialog-close]]:place-items-center [&_button]:min-h-11 [&_input:not([type=checkbox])]:min-h-11 max-sm:[&_input]:text-base max-sm:[&_textarea]:text-base'
  const formId=isEdit?'student-edit-'+editTarget.id:'student-create'
  return (
    <Dialog open={open} onOpenChange={v=>{if(!v)close()}}>
      <DialogContent className={panel} onOpenAutoFocus={e=>{e.preventDefault();if(!isEdit)document.getElementById("name")?.focus()}}>
        <DialogHeader className="min-w-0 border-b px-5 py-4 pr-16 text-left">
          <DialogTitle className="min-w-0 [overflow-wrap:anywhere]">{editTarget?.name??'학생 등록'}</DialogTitle>
          <DialogDescription className="line-clamp-2 break-words">{isEdit?description||'학생 정보 수정':'이름만 입력해도 등록할 수 있어요.'}</DialogDescription>
        </DialogHeader>
        <div className="min-w-0 space-y-5 overflow-y-auto overscroll-contain p-5">
        {actions&&<div className="space-y-2" inert={dirty||isPending}>{actions}</div>}
        <form id={formId} onSubmit={event=>{
          const invite=(event.nativeEvent as SubmitEvent).submitter?.getAttribute('value')==='invite'
          return handleSubmit(values=>onSubmit(values,invite))(event)
        }} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="name">이름 *</Label>
            <Input id="name" placeholder="홍길동" {...register('name', { validate: value=>!!value?.trim()||'이름을 입력해주세요' })} />
            {errors.name && <p className="text-xs text-red-500">{errors.name.message}</p>}
          </div>

          {!isEdit&&<div className="space-y-3">
            <div className="space-y-2">
              <Label htmlFor="student-class">수강 반</Label>
              <NativeSelect id="student-class" className="h-11 w-full min-w-0 rounded-xl border border-input bg-background px-3 text-base sm:text-sm"
                {...register('class_id')}>
                <option value="">나중에 배정</option>
                {classes.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}
              </NativeSelect>
            </div>
            {classId&&<div className="space-y-2">
              <Label htmlFor="student-start">수강 시작일</Label>
              <Input id="student-start" type="date" {...register('joined_at',{validate:v=>!classId||!!v||'시작일을 선택하세요.'})}/>
              <p className="text-xs text-muted-foreground">이 날짜부터 수업일에 맞춰 모의고사와 단어시험이 열려요.</p>
              {errors.joined_at&&<AlertMessage className="text-sm text-destructive">{errors.joined_at.message}</AlertMessage>}
            </div>}
          </div>}
          <div className={isEdit?'space-y-3 border-t pt-4':'space-y-3'}>
            {([['phone','학생','student'],['mother_phone','어머니','mother'],['father_phone','아버지','father']] as const).map(([field,label,role])=>{
              const guardian=account?.guardians.find(g=>g.role===role)
              const status=role==='student'?account?.status:guardian?guardian.linked?'연결 완료':'미가입':account?'번호 없음':''
              return <div key={field} className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <Label htmlFor={field}>{label} 연락처</Label>
                  {status&&<span className="text-xs text-muted-foreground">{status==='연결 완료'?'카카오 연결 완료':status}</span>}
                </div>
                <Input id={field} type="tel" inputMode="tel" placeholder="010-0000-0000" {...register(field)}/>
                {field==='phone'&&errors.phone&&<AlertMessage className="text-sm text-destructive">{errors.phone.message}</AlertMessage>}
                {field==='phone'&&status==='동의 필요'&&<p className="text-xs text-muted-foreground">카카오 로그인에서 전화번호 제공 동의를 확인하세요.</p>}
                {field==='phone'&&status==='번호 불일치'&&<p className="text-xs text-muted-foreground">카카오 번호 {account?.verified} · 본인과 연락처를 확인한 뒤 학생용 로그인 주소를 안내하세요.</p>}
              </div>
            })}
          </div>

          <details open={isEdit||undefined} className="border-t">
            <summary className="cursor-pointer py-4 text-sm font-medium">{isEdit ? '학교·학년·메모' : '학교·메모 (선택)'}</summary>
            <div className="space-y-4">
          <Controller
            name="school"
            control={control}
            render={({ field }) => (
              <SchoolField initialName={editTarget?.school ?? ''} onTeacherChange={field.onChange}/>
            )}
          />
          {isEdit && <div className="space-y-2">
              <Label>학년</Label>
              <Controller
                name="grade"
                control={control}
                render={({ field }) => (
                  <Select value={field.value} onValueChange={field.onChange}>
                    <SelectTrigger className="w-full" aria-label="학년">
                      <SelectValue placeholder="선택" />
                    </SelectTrigger>
                    <SelectContent>
                      {GRADE_OPTIONS.map((o) => (
                        <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              />
          </div>}

          <div className="space-y-2">
            <Label htmlFor="memo">메모</Label>
            <Textarea id="memo" placeholder="특이사항 등" rows={2} {...register('memo')} />
          </div>

            </div>
          </details>

          {/* 수정: 수강 중인 수업 + 입원일 편집 */}
          {isEdit&&<div className="border-t pt-4 text-sm">
            <h3 className="font-semibold">수강 이력</h3>
            {!enrollments.length&&<p className="mt-2 text-muted-foreground">{loadingHistory?'조회 중…':historyError?'수강 이력을 불러오지 못했습니다.':'수강 이력이 없습니다.'}</p>}
          </div>}
          {isEdit && enrollments.length > 0 && (
            <div className="space-y-2">
              <p className="text-xs text-muted-foreground">수업별 입원일은 별도로 저장됩니다.</p>
              <div className="space-y-2">
                {enrollments.map((e) => {
                  const current = editingJoinedAt[e.class_id] ?? (e.joined_at ? e.joined_at.slice(0, 10) : '')
                  const original = e.joined_at ? e.joined_at.slice(0, 10) : ''
                  const isDirty = current !== original
                  const canReenroll = !!e.left_at && !!e.class && !e.class.archived_at
                  return (
                    <div key={e.class_id} className="space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className={`min-w-24 flex-1 break-words text-sm ${e.left_at ? 'text-muted-foreground' : 'text-foreground'}`}>
                          {e.class?.name ?? '-'}
                          {e.left_at && <span className="ml-1 text-xs">({e.joined_at?.slice(0,10)} ~ {e.left_at.slice(0,10)} 퇴원)</span>}
                        </span>
                        {e.left_at ? (
                          canReenroll && reenrollTarget !== e.class_id && (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              className="h-7 px-2 text-xs"
                              onClick={() => {
                                setReenrollTarget(e.class_id)
                                setReenrollDate(new Date().toISOString().slice(0, 10))
                              }}
                            >
                              재원 전환
                            </Button>
                          )
                        ) : (
                          <>
                            <Input
                              type="date"
                              aria-label={(e.class?.name??'수업')+' 입원일'}
                              value={current}
                              onChange={(ev) => setEditingJoinedAt((prev) => ({ ...prev, [e.class_id]: ev.target.value }))}
                              className="w-36 h-7 text-xs"
                            />
                            {isDirty && (
                              <Button
                                type="button"
                                size="sm"
                                className="h-7 px-2 text-xs"
                                disabled={isPending||!current}
                                onClick={() => {
                                  if (!editTarget) return
                                  updateJoinedAt.mutate({ classId: e.class_id, studentId: editTarget.id, joined_at: current },{onSuccess:()=>{
                                    setEditingJoinedAt(prev=>{const next={...prev};delete next[e.class_id];return next})
                                  }})
                                }}
                              >
                                날짜 저장
                              </Button>
                            )}
                          </>
                        )}
                      </div>
                      {reenrollTarget === e.class_id && (
                        <p className="px-2 text-xs text-gray-400">재입원일 이후 주차부터 채점·문자 대상에 포함됩니다</p>
                      )}
                      {reenrollTarget === e.class_id && (
                        <div className="flex flex-wrap items-center gap-2 rounded-md bg-muted px-2 py-1.5">
                          <span className="text-xs text-gray-500">재입원일</span>
                          <Input
                            type="date"
                            value={reenrollDate}
                            onChange={(ev) => setReenrollDate(ev.target.value)}
                            className="w-36 h-7 text-xs"
                          />
                          <Button
                            type="button"
                            size="sm"
                            className="h-7 px-2 text-xs"
                            disabled={reenrollStudent.isPending || !reenrollDate}
                            onClick={async () => {
                              if (!editTarget) return
                              await reenrollStudent.mutateAsync({ classId: e.class_id, studentId: editTarget.id, joined_at: reenrollDate })
                              setReenrollTarget(null)
                            }}
                          >
                            {reenrollStudent.isPending ? '처리 중...' : '확정'}
                          </Button>
                          <Button type="button" size="sm" variant="ghost" className="h-7 px-2 text-xs" onClick={() => setReenrollTarget(null)}>
                            취소
                          </Button>
                        </div>
                      )}
                    </div>
                  )
                })}
              </div>
            </div>
          )}

          {/* 수정: 퇴원 처리 — 재원 중인 수업이 있을 때만 */}
          {isEdit&&(hasActiveEnrollment||removeAction)&&<details className="border-t text-sm">
            <summary className="cursor-pointer py-4 font-medium text-muted-foreground">{removeAction?'퇴원·삭제 관리':'퇴원 관리'}</summary>
          {isEdit && hasActiveEnrollment && (
            <div className="space-y-2 rounded-lg border border-dashed p-3">

              {withdrawConfirm ? (
                <div className="space-y-2">
                  <div className="space-y-1">
                    <Label>퇴원일</Label>
                    <Input type="date" value={withdrawDate} onChange={(e) => setWithdrawDate(e.target.value)} className="w-full" />
                  </div>
                  <p className="text-xs text-gray-400">모든 수업에서 퇴원 처리됩니다.</p>
                  <div className="flex gap-2">
                    <Button type="button" variant="destructive" size="sm" onClick={handleWithdraw} disabled={dirty||isPending}>
                      {withdrawStudent.isPending ? '처리 중...' : '퇴원 확정'}
                    </Button>
                    <Button type="button" variant="ghost" size="sm" onClick={() => setWithdrawConfirm(false)}>취소</Button>
                  </div>
                </div>
              ) : (
                <Button type="button" variant="outline" size="sm" className="text-destructive" disabled={dirty||isPending} onClick={() => setWithdrawConfirm(true)}>
                  퇴원 처리
                </Button>
              )}
            </div>
          )}

          {removeAction&&<div inert={dirty||isPending} className="mt-2">{removeAction}</div>}
          </details>}
        </form>
        </div>
        <div className="border-t bg-background px-5 py-4">
          {closing&&dirty?<AlertMessage as="div" className="space-y-3">
            <p className="text-sm font-medium">저장하지 않은 변경사항을 버릴까요?</p>
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={()=>setClosing(false)}>계속 수정</Button>
              <Button variant="outline" className="text-destructive" onClick={onClose}>변경사항 버리기</Button>
            </div>
          </AlertMessage>:!isEdit?<>
            {onInvite?<div className="space-y-2">
              <p className="text-xs text-muted-foreground">{canInvite?'다음 화면에서 받는 사람을 확인한 뒤 발송해요.':'수강 반을 선택하면 가입 알림톡을 준비할 수 있어요.'}</p>
              <div className="grid grid-cols-[auto_1fr] gap-2 max-[340px]:grid-cols-1">
                <Button form={formId} type="submit" variant="secondary" className="h-12 px-3" disabled={isPending}>학생 등록만</Button>
                <Button form={formId} type="submit" value="invite" className="h-12 px-2" disabled={isPending||!canInvite}>등록 후 알림톡 보내기</Button>
              </div>
            </div>:<div className="flex gap-2">
              <Button variant="secondary" className="flex-1" onClick={close} disabled={isPending}>취소</Button>
              <Button form={formId} type="submit" className="flex-[2]" disabled={isPending}>{isPending?'등록 중…':'학생 등록'}</Button>
            </div>}
          </>:<>
            {dirty&&<p className="mb-2 text-xs text-muted-foreground">{changedDate?'변경한 입원일은 수강 이력에서 날짜 저장을 눌러 주세요.':'저장 후 가입 안내를 열 수 있어요.'}</p>}
            <div className="flex flex-wrap items-center gap-2 [&_button]:whitespace-normal">
              <Button variant="secondary" className="flex-1" disabled={isPending} onClick={close}>{dirty?'취소':'닫기'}</Button>
              <Button type="submit" form={formId} className="flex-[2]" disabled={!modified||isPending||changedDate}>{updateStudent.isPending?'저장 중…':'변경사항 저장'}</Button>
            </div>
          </>}
        </div>
      </DialogContent>
    </Dialog>
  )
}
