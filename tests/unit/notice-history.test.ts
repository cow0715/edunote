import { expect, it, vi } from 'vitest'
import { NoticePage } from '@/components/course/notice-page'
import type { Held } from '@/lib/notice-center'

const { owner } = vi.hoisted(() => ({ owner: vi.fn() }))
vi.mock('@/components/course/notice-data', () => ({ noticeOwner: owner }))
vi.mock('@/components/course/notice-center', () => ({ NoticeCenter: () => null }))

it('keeps the original vocabulary event once with its actionable status, including for students with the same name', async () => {
  const created_at = '2026-12-14T05:00:00Z'
  const held = { class_id: 'c', student_id: 's', kind: 'vocab', event_key: 'test:1', detail: '3주차 · 오답 2개', created_at }
  const notice = { student_id: 's', test_id: 'test', round_number: 1, delivery_status: 'no_phone', created_at }
  const rows: Record<string, unknown[]> = {
    student: [{ id: 's', name: '가상학생' }, { id: 'other', name: '가상학생' }],
    week: [{ id: 'w', class_id: 'c' }],
    vocab_test: [{ id: 'test', week_id: 'w' }, { id: 'old', week_id: 'w' }],
    course_notice_hold: [
      { ...held, id: 'matched' },
      { ...held, id: 'different-round', event_key: 'test:2' },
      { ...held, id: 'different-student', student_id: 'other' },
      { ...held, id: 'different-class', class_id: 'd' },
      { ...held, id: 'different-kind', kind: 'mock' },
    ],
    course_vocab_retry_notice: [notice, { ...notice, test_id: 'old', delivery_status: 'delivered' }],
  }
  const db = {
    from: (table: string) => ({
      data: rows[table] ?? [],
      select(fields: string) {
        if (table === 'course_vocab_retry_notice') expect(fields.split(',')).toContain('round_number')
        if (table === 'course_notice_hold') expect(fields.split(',')).toContain('event_key')
        return this
      },
      eq() { return this }, order() { return this }, limit() { return this },
      in() { return this }, not() { return this }, returns() { return this },
    }),
  }
  owner.mockResolvedValue({ db, classes: [{ id: 'c' }, { id: 'd' }], teacher: 'teacher' })
  const page = await NoticePage({ showHistory: true })
  const history: Held[] = page.props.history
  expect(history).toHaveLength(6)
  expect(history.filter(row => row.status === 'no_phone')).toEqual([
    expect.objectContaining({ id: 'matched', studentId: 's', classId: 'c', detail: held.detail, date: held.created_at }),
  ])
  expect(history.filter(row => row.status === '승인 대기')).toHaveLength(4)
  expect(history.find(row => row.status === 'delivered')).toMatchObject({ studentId: 's', detail: '기존 단어 재시험' })
})
