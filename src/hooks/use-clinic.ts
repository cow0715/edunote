import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from '@/components/ui/feedback'
import { ClinicAttendance, ClinicEnrollment, ClinicSlot, ClinicStudent, ClinicWeekday } from '@/lib/types'

export type ClinicOverview = {
  classes: { id:string; name:string }[]
  slots: ClinicSlot[]
  enrollments: ClinicEnrollment[]
  students: ClinicStudent[]
}

export type ClinicAttendanceResponse = {
  slot: ClinicSlot | null
  attendance: ClinicAttendance[]
  enrollments: ClinicEnrollment[]
}

export type ClinicAttendanceSummary = {
  from_date: string
  to_date: string
  totals: {
    scheduled: number
    present: number
    absent: number
    missing: number
  }
  students: {
    student_id: string
    student_name: string
    scheduled: number
    present: number
    absent: number
    missing: number
    attendance_rate: number | null
    last_absent_date: string | null
    last_missing_date: string | null
  }[]
}

export function useClinic() {
  return useQuery<ClinicOverview>({
    queryKey: ['clinic'],
    refetchOnWindowFocus: 'always',
    refetchInterval: 30000,
    queryFn: async () => {
      const res = await fetch('/api/clinic')
      if (!res.ok) throw new Error((await res.json()).error ?? '보충수업 정보를 불러오지 못했습니다')
      return res.json()
    },
  })
}

export function useSaveClinicSlots() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({class_id, slots}: {class_id:string; slots: {
      weekday: ClinicWeekday
      starts_at: string
      ends_at: string
      is_active: boolean
    }[]}) => {
      const res = await fetch('/api/clinic/slots', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ class_id, slots }),
      })
      if (!res.ok) throw new Error((await res.json()).error ?? '보충수업 요일 저장 실패')
      return res.json()
    },
    onSuccess: async () => {
      void qc.invalidateQueries({queryKey:['clinic-sms']})
      await qc.invalidateQueries({ queryKey: ['clinic'] })
      qc.invalidateQueries({ queryKey: ['clinic-attendance'] })
      toast.success('클리닉 시간표를 저장했어요')
    },
    onError: (e: Error) => toast.error(e.message),
  })
}

export function useSaveClinicEnrollment() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (body: {
      student_id: string
      clinic_slot_id: string
      start_date?: string
      action?: 'enroll' | 'unenroll'
    }) => {
      const res = await fetch('/api/clinic/enrollments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
      if (!res.ok) throw new Error((await res.json()).error ?? '보충수업 배정 실패')
      return res.json()
    },
    onSuccess: async (_, body) => {
      toast.success(body.action==='unenroll'?'클리닉 배정을 해제했어요':'클리닉에 배정했어요')
      void qc.invalidateQueries({queryKey:['clinic-sms']})
      await qc.invalidateQueries({ queryKey: ['clinic'] })
      qc.invalidateQueries({ queryKey: ['clinic-attendance'] })
    },
    onError: (e: Error) => toast.error(e.message),
  })
}

export function useClinicAttendance(date: string, classId: string) {
  return useQuery<ClinicAttendanceResponse>({
    queryKey: ['clinic-attendance', date, classId],
    refetchOnWindowFocus: 'always',
    refetchInterval: 10000,
    queryFn: async () => {
      const res = await fetch(`/api/clinic/attendance?date=${encodeURIComponent(date)}${classId ? "&class_id="+encodeURIComponent(classId) : ""}`)
      if (!res.ok) throw new Error((await res.json()).error ?? '보충수업 출석 조회 실패')
      return res.json()
    },
    enabled: !!date && !!classId,
  })
}

export function useClinicAttendanceSummary(days = 56) {
  return useQuery<ClinicAttendanceSummary>({
    queryKey: ['clinic-attendance-summary', days],
    refetchOnWindowFocus: 'always',
    refetchInterval: 30000,
    queryFn: async () => {
      const res = await fetch(`/api/clinic/attendance-summary?days=${days}`)
      if (!res.ok) throw new Error((await res.json()).error ?? '클리닉 출석 요약 조회 실패')
      return res.json()
    },
  })
}

export function useSaveClinicAttendance(date: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (body: {
      date: string
      clinic_slot_id: string
      records: { student_id: string; status: 'present' | 'absent' }[]
    }) => {
      const res = await fetch('/api/clinic/attendance', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
      if (!res.ok) throw new Error((await res.json()).error ?? '보충수업 출석 저장 실패')
      return res.json()
    },
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ['clinic-attendance', date] })
      qc.invalidateQueries({ queryKey: ['clinic-attendance-summary'] })
      toast.success('클리닉 출석을 저장했어요')
    },
    onError: (e: Error) => toast.error(e.message),
  })
}
