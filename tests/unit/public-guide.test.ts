import { NextRequest } from 'next/server'
import { describe, expect, it, vi } from 'vitest'
import { nextMockRound, pendingMock } from '@/lib/mock-retries'
import { latest, questions, metrics, report } from '@/app/guide/learning'
import { proxy } from '@/proxy'

const getUser = vi.hoisted(() => vi.fn().mockResolvedValue({ data: { user: null } }))
vi.mock('@supabase/ssr', () => ({ createServerClient: () => ({ auth: { getUser } }) }))

describe('public class walkthrough', () => {
  it.each(['GET','HEAD'])('serves /guide %s without a staff or classroom session', async method => {
    getUser.mockClear()
    const res = await proxy(new NextRequest('http://localhost/guide', {method}))
    expect(res.headers.get('x-middleware-next')).toBe('1')
    expect(getUser).not.toHaveBeenCalled()
    expect(res.cookies.getAll()).toHaveLength(0)
  })
  it.each([['/guide','POST'],['/guide/report','GET'],['/guide-admin','GET'],['/api/guide','GET']])(
    'keeps %s %s protected', async (path, method) => {
      const res = await proxy(new NextRequest('http://localhost'+path, {method}))
      expect(res.headers.get('location')).toBe('http://localhost/login')
    })
  it('uses the classroom grading and retry rules without touching the original marks', () => {
    const {items, answers, result} = latest
    expect(result).toMatchObject({score:91, total:100, correct:42})
    expect(pendingMock(items,answers,[])).toEqual([36,38,39])
    const form = new FormData()
    form.set('revision','0')
    for(const q of questions) form.set('pick'+q.number,String(q.number===38 ? 1 : q.answer))
    const first = nextMockRound(items,answers,[],form)
    expect(first.remaining).toEqual([38])
    const last = new FormData()
    last.set('revision','1')
    last.set('pick38','2')
    const second = nextMockRound(items,answers,[first],last)
    expect(pendingMock(items,answers,[first,second])).toEqual([])
    expect(result.wrong.map(q=>q.number)).toEqual([36,38,39])
    expect(metrics.at(-1)?.mock).toMatchObject({correct:42,total:45})
    expect(report.vocabWords).toHaveLength(30)
  })
})
