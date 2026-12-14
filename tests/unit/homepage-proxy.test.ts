import { NextRequest } from 'next/server'
import { expect, it, vi } from 'vitest'
import { proxy } from '@/proxy'

const getUser = vi.hoisted(() => vi.fn().mockResolvedValue({ data: { user: null } }))
vi.mock('@supabase/ssr', () => ({ createServerClient: () => ({ auth: { getUser } }) }))

it.each(['/teacher', '/teacher/', '/teacher/classes', '/teacher/schedule.csv', '/teacher/notices/winter'])(
  'serves %s without requesting a student or staff session', async path => {
    getUser.mockClear()
    const res = await proxy(new NextRequest('http://localhost' + path))
    expect(res.headers.get('x-middleware-next')).toBe('1')
    expect(getUser).not.toHaveBeenCalled()
  }
)

it.each(['/', '/teachers', '/teacher-admin', '/api/homepage'])(
  'preserves the login requirement outside the public website at %s', async path => {
    const res = await proxy(new NextRequest('http://localhost' + path))
    expect(res.headers.get('location')).toBe('http://localhost/login')
  }
)

it.each([['/ask?view=mine','GET'],['/ask?view=write','GET'],['/api/homepage/questions','GET'],
  ['/api/homepage/questions','POST'],['/api/homepage/logout','POST']])(
  'lets the question handler check %s %s without requiring a staff account', async (path, method) => {
    getUser.mockClear()
    const res = await proxy(new NextRequest('http://localhost'+path,{method}))
    expect(res.headers.get('x-middleware-next')).toBe('1')
    expect(getUser).not.toHaveBeenCalled()
  }
)

it.each(['/homepage','/api/homepage/logout','/api/homepage/questions/edit','/ask-other','/homepage-view/edit.css'])(
  'protects non-public GET %s', async path => {
    const res = await proxy(new NextRequest('http://localhost'+path))
    expect(res.headers.get('location')).toBe('http://localhost/login')
  }
)
