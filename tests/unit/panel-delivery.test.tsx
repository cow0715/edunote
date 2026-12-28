// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { SmsSheet } from '@/components/grade/sms-sheet'
import { ClinicSmsSheet } from '@/components/messages/clinic-sms-sheet'

vi.mock('@/hooks/use-prompts', () => ({ usePrompt: () => ({}), useSavePrompt: () => ({}) }))
afterEach(() => { cleanup(); vi.unstubAllGlobals() })

it.each(['주차', '클리닉'])('%s 문자에서 성공한 수신자는 재시도에서 제외한다', async name => {
  const sent: string[][] = []
  vi.stubGlobal('confirm', () => true)
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    if (url === '/api/sms/send') {
      const { targets } = JSON.parse(String(init?.body)) as {targets: {recipientLabel:string}[]}
      sent.push(targets.map(t => t.recipientLabel))
      return Response.json(targets.map((target, i) => ({...target, success:i===0, error:i ? '번호 확인' : ''})))
    }
    return Response.json({messages:[{student_id:'s',student_name:'김학생',phone:'01000000000',
      mother_phone:'01000000001',father_phone:null,message:'수업 안내',student_data:null}]})
  })
  const weekly = name === '주차'
  render(<QueryClientProvider client={new QueryClient()}>
    {weekly ? <SmsSheet weekId="w" weekNumber={1}/> : <ClinicSmsSheet date="2026-12-28" classId="a" classNameLabel="A"/>}
  </QueryClientProvider>)
  fireEvent.click(screen.getByRole('button', {name:weekly ? '문자 발송' : '클리닉 문자'}))
  fireEvent.click(await screen.findByRole('button', {name:'발송'}))
  await screen.findByText('일부 실패')
  fireEvent.click(screen.getByRole('button', {name:'발송'}))
  await waitFor(() => expect(sent).toEqual([['어머니','학생'],['학생']]))
  await waitFor(() => expect(screen.queryByText('일부 실패')).toBeNull())
})
