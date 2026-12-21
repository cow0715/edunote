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

const path='/api/homepage/questions/fedcba98-1234-4321-aaaa-0123456789ab'
it.each([
  [path,'DELETE',true],[path+'/withdraw','POST',true],[path+'/withdraw','GET',false],
  [path,'POST',false],[path+'/photo','GET',false],['/api/homepage/questions/invalid','DELETE',false],
  ['/api/homepage/maintenance','GET',false],['/api/homepage/maintenance','POST',false],
  ['/ask/privacy','GET',true],['/ask/privacy','HEAD',true],['/ask/privacy','POST',false],
  ['/api/homepage/admin/questions/123','DELETE',false],
])('restricts session exceptions at %s %s',async(url,method,allowed)=>{
  getUser.mockClear()
  const res=await proxy(new NextRequest('http://localhost'+url,{method}))
  expect(res.headers.get('x-middleware-next')==='1').toBe(allowed)
  expect(getUser).toHaveBeenCalledTimes(allowed?0:1)
})
