'use client'
import { ActionControl } from '@/components/ui/interaction'
import { confirmAction } from '@/components/ui/confirm-action'

import hoverStyles from '@/components/ui/backoffice-interactions.module.css'

import { useEffect, useState } from 'react'
import { useForm } from 'react-hook-form'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Class } from '@/lib/types'
import { useCreateClass, useUpdateClass } from '@/hooks/use-classes'

interface FormValues {
  name: string
  description: string
  academic_year: number | null
  school_name: string
  grade_level: number | null
  start_date: string
  end_date: string
}

interface Props {
  open: boolean
  onClose: () => void
  editTarget?: Class
}

const DAYS = [
  { key: 'mon', label: '월' },
  { key: 'tue', label: '화' },
  { key: 'wed', label: '수' },
  { key: 'thu', label: '목' },
  { key: 'fri', label: '금' },
  { key: 'sat', label: '토' },
  { key: 'sun', label: '일' },
]

export function ClassFormDialog({ open, onClose, editTarget }: Props) {
  const isEdit = !!editTarget
  const createClass = useCreateClass()
  const updateClass = useUpdateClass()
  const [scheduleDays, setScheduleDays] = useState<string[]>([])
  const [classType, setClassType] = useState<'regular' | 'special'>('regular')

  const { register, handleSubmit, reset, formState: { errors, isDirty } } = useForm<FormValues>()

  // 다이얼로그가 열리거나 대상이 바뀌면 로컬 state 를 초기화한다.
  // 렌더 중 조정(React 공식 패턴) — effect 로 하면 이전 수업의 요일/유형이 한 프레임 보인다.
  const targetKey = `${open}:${editTarget?.id ?? 'new'}`
  const [syncedKey, setSyncedKey] = useState<string | null>(null)
  if (syncedKey !== targetKey) {
    setSyncedKey(targetKey)
    if (open) {
      setScheduleDays(editTarget?.schedule_days ?? [])
      setClassType(editTarget?.class_type ?? 'regular')
    }
  }

  // react-hook-form 의 reset 은 외부 스토어를 건드리므로 렌더 중이 아니라 커밋 후에 호출한다.
  useEffect(() => {
    if (open) {
      reset(editTarget
        ? {
            name: editTarget.name,
            description: editTarget.description ?? '',
            academic_year: editTarget.academic_year ?? new Date(editTarget.start_date).getFullYear(),
            school_name: editTarget.school_name ?? '',
            grade_level: editTarget.grade_level ?? null,
            start_date: editTarget.start_date,
            end_date: editTarget.end_date,
          }
        : { name: '', description: '', academic_year: new Date().getFullYear(), school_name: '', grade_level: null, start_date: '', end_date: '' }
      )
    }
  }, [open, editTarget, reset])

  function toggleDay(day: string) {
    setScheduleDays((prev) =>
      prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day]
    )
  }

  function onSubmit(values: FormValues) {
    if (isPending) return
    if (isEdit && editTarget) {
      updateClass.mutate({ id: editTarget.id, ...values, schedule_days: scheduleDays, class_type: classType }, { onSuccess: () => onClose() })
    } else {
      createClass.mutate({ ...values, schedule_days: scheduleDays, class_type: classType, learning_mode: 'csat', period_label: '수능 과정' }, { onSuccess: () => onClose() })
    }
  }

  const isPending = createClass.isPending || updateClass.isPending

  async function close() {
    if (isPending) return
    const changed = isDirty || classType !== (editTarget?.class_type ?? 'regular') ||
      [...scheduleDays].sort().join() !== [...(editTarget?.schedule_days ?? [])].sort().join()
    if (!changed || await confirmAction('저장하지 않은 수업 정보를 버리고 닫을까요?')) onClose()
  }

  return (
    <Dialog open={open} onOpenChange={v => { if (!v) close() }}>
      <DialogContent className="admin-panel grid-cols-1 scroll-pb-24 sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{isEdit ? '수업 수정' : '수업 생성'}</DialogTitle>
        </DialogHeader>

        <form onSubmit={handleSubmit(onSubmit)} className="min-w-0">
          <fieldset disabled={isPending} className="grid min-w-0 grid-cols-1 gap-4 pt-2">
          <div className="space-y-2">
            <Label htmlFor="name">수업명 *</Label>
            <Input
              id="name"
              placeholder="예) 중3 심화반"
              {...register('name', { required: '수업명을 입력해주세요' })}
            />
            {errors.name && <p className="text-xs text-red-500">{errors.name.message}</p>}
          </div>

          <div className="space-y-2">
            <Label>수업 구분</Label>
            <div className="flex flex-wrap gap-1.5">
              {([['regular', '정규반'], ['special', '특강반']] as const).map(([key, label]) => (
                <ActionControl
                  key={key}
                  type="button"
                  aria-pressed={classType === key}
                  onClick={() => setClassType(key)}
                  className={`${hoverStyles.choice} rounded-xl border px-3 py-1.5 text-sm font-medium transition-colors
                    ${classType === key
                      ? 'bg-[var(--control-selected)] text-[var(--control-on-selected)] border-ring'
                      : 'bg-card text-muted-foreground border-border hover:bg-muted'
                    }`}
                >
                  {label}
                </ActionControl>
              ))}
            </div>
            {classType === 'special' && (
              <p className="text-xs text-muted-foreground">특강반 성적은 정규반과 분리되어 계산·발송됩니다</p>
            )}
          </div>

          <div className="space-y-2">
            <Label htmlFor="description">설명</Label>
            <Textarea
              id="description"
              placeholder="수업에 대한 간단한 설명"
              rows={2}
              {...register('description')}
            />
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 max-sm:[&>div:nth-child(2)]:order-last max-sm:[&>div:nth-child(2)]:col-span-2">
            <div className="space-y-2">
              <Label htmlFor="academic_year">학년도</Label>
              <Input
                id="academic_year"
                type="number"
                placeholder="2026"
                {...register('academic_year', { valueAsNumber: true })}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="school_name">학교</Label>
              <Input
                id="school_name"
                placeholder="용산고"
                {...register('school_name')}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="grade_level">학년</Label>
              <Input
                id="grade_level"
                type="number"
                min={1}
                max={3}
                placeholder="1"
                {...register('grade_level', { valueAsNumber: true })}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 min-[410px]:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="start_date">시작일 *</Label>
              <Input
                id="start_date"
                type="date"
                {...register('start_date', { required: '시작일을 선택해주세요' })}
              />
              {errors.start_date && <p className="text-xs text-red-500">{errors.start_date.message}</p>}
            </div>
            <div className="space-y-2">
              <Label htmlFor="end_date">종료일 *</Label>
              <Input
                id="end_date"
                type="date"
                {...register('end_date', { required: '종료일을 선택해주세요' })}
              />
              {errors.end_date && <p className="text-xs text-red-500">{errors.end_date.message}</p>}
            </div>
          </div>

          <div className="space-y-2">
            <Label>수업 요일</Label>
            <div className="flex flex-wrap gap-1.5">
              {DAYS.map(({ key, label }) => (
                <ActionControl
                  key={key}
                  type="button"
                  aria-pressed={scheduleDays.includes(key)}
                  onClick={() => toggleDay(key)}
                  className={`${hoverStyles.choice} flex size-11 items-center justify-center rounded-xl text-sm font-medium transition-colors border
                    ${scheduleDays.includes(key)
                      ? 'bg-[var(--control-selected)] text-[var(--control-on-selected)] border-ring'
                      : 'bg-card text-muted-foreground border-border hover:bg-muted'
                    }`}
                >
                  {label}
                </ActionControl>
              ))}
            </div>
            {scheduleDays.length > 0 && (
              <p className="text-xs text-muted-foreground">
                주 {scheduleDays.length}회 · 선택된 요일로 주차가 자동 생성됩니다
              </p>
            )}
          </div>

          <div className="sticky -bottom-6 -mx-6 -mb-6 flex justify-end gap-2 border-t bg-popover px-6 py-3">
            <Button type="button" variant="outline" onClick={close} disabled={isPending}>
              취소
            </Button>
            <Button type="submit" disabled={isPending}>
              {isPending ? '저장 중...' : isEdit ? '수정' : '생성'}
            </Button>
          </div>
          </fieldset>
        </form>
      </DialogContent>
    </Dialog>
  )
}
