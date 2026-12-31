import { useInfiniteQuery } from '@tanstack/react-query'

const PAGE_SIZE = 30

export type MessageLog = {
  id: string
  student_id: string
  week_id: string | null
  message: string
  scheduled_at?:string|null
  sent_at: string
  message_type?: string
  mock_exam_id?: string | null
  mock_exam_report_id?: string | null
  recipient_label?: string | null
  phone?: string | null
  status?: string
  error_message?: string | null
  student?: { id: string; name: string; mother_phone: string | null; father_phone: string | null; phone: string | null }
  week?: {
    id: string
    week_number: number
    display_label?: string
    start_date?: string | null
    class_id: string
    class?: { id: string; name: string }
  } | null
}

export function useInfiniteMessageLogs() {
  return useInfiniteQuery({
    queryKey: ['message-logs-infinite'],
    queryFn: async ({ pageParam }) => {
      const res = await fetch(`/api/message-logs?limit=${PAGE_SIZE}&offset=${pageParam}`)
      if (!res.ok) throw new Error('조회 실패')
      const data = await res.json()
      return data as { logs: MessageLog[]; total: number }
    },
    getNextPageParam: (lastPage, allPages) => {
      const loaded = allPages.reduce((sum, p) => sum + p.logs.length, 0)
      return loaded < lastPage.total ? loaded : undefined
    },
    initialPageParam: 0,
  })
}
