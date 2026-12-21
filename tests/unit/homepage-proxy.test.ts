import { NextRequest } from 'next/server'
import { expect, it, vi } from 'vitest'
import { proxy } from '@/proxy'

const getUser = vi.hoisted(() => vi.fn().mockResolvedValue({ data: { user: null } }))
vi.mock('@supabase/ssr', () => ({ createServerClient: () => ({ auth: { getUser } }) }))

it('only serves the current local preview and its downloads in development', async () => {
  vi.stubEnv('NODE_ENV', 'development')
  try {
    for (const path of ['/teacher/manage', '/teacher/samples/sample-syntax']) {
      const response = await proxy(new NextRequest('http://localhost' + path))
      expect(response.headers.get('x-middleware-next'), path).toBe('1')
    }
    for (const path of ['/teacher/designs', '/teacher/classes', '/teacher/schedule.csv', '/teacher/notices/winter']) {
      expect((await proxy(new NextRequest('http://localhost' + path))).status, path).toBe(404)
    }
  } finally { vi.unstubAllEnvs() }
})

it.each(['/teacher', '/teacher/', '/teacher/ask-status', '/teacher/ask-status/'])(
  'serves %s without requesting a student or staff session', async path => {
    getUser.mockClear()
    const res = await proxy(new NextRequest('http://localhost' + path))
    expect(res.headers.get('x-middleware-next')).toBe('1')
    expect(getUser).not.toHaveBeenCalled()
  }
)

it('keeps sample routes local while serving the landing page and Pages question status in production', async () => {
  vi.stubEnv('NODE_ENV','production')
  getUser.mockClear()
  try {
    for (const path of ['/teacher','/teacher/','/teacher/ask-status','/teacher/ask-status/']) {
      const response = await proxy(new NextRequest('http://localhost'+path))
      expect(response.headers.get('x-middleware-next'), path).toBe('1')
    }
    for (const path of ['/teacher/designs','/teacher/schedule.csv','/teacher/notices/winter',
      '/teacher/reviews/example','/teacher/classes','/teacher/manage','/teacher/samples/sample-syntax','/teacher/ask-status/extra']) {
      const response = await proxy(new NextRequest('http://localhost'+path))
      expect(response.status, path).toBe(404)
    }
    expect(getUser).not.toHaveBeenCalled()
  } finally { vi.unstubAllEnvs() }
})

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
  ['/homepage-view/site.css','GET',true],['/homepage-view/site.css','POST',false],
  ['/homepage-view/PretendardVariable.woff2','HEAD',true],
  [path,'DELETE',true],[path+'/withdraw','POST',true],[path+'/withdraw','GET',false],
  [path,'POST',false],[path+'/photo','GET',false],['/api/homepage/questions/invalid','DELETE',false],
  ['/api/homepage/maintenance','GET',true],['/api/homepage/maintenance','POST',false],
  ['/ask/privacy','GET',true],['/api/homepage/admin/questions/123','DELETE',false],
])('restricts session exceptions at %s %s',async(url,method,allowed)=>{
  getUser.mockClear()
  const res=await proxy(new NextRequest('http://localhost'+url,{method}))
  expect(res.headers.get('x-middleware-next')==='1').toBe(allowed)
  expect(getUser).toHaveBeenCalledTimes(allowed?0:1)
})

it('rewrites the homepage development host without changing legacy root routing', async () => {
  vi.stubEnv('NODE_ENV', 'development')
  try {
    const origin = 'http://edunote.localhost:3087'
    const host = { host: 'edunote.localhost:3087' }
    const response = await proxy(new NextRequest(origin, { headers: host }))
    expect(response.headers.get('x-middleware-rewrite')).toBe(origin + '/teacher')
    const legacy = await proxy(new NextRequest('http://localhost:3087/', { headers: { host: 'localhost:3087' } }))
    expect(legacy.headers.get('x-middleware-rewrite')).toBeNull()
  } finally { vi.unstubAllEnvs() }
})

it.each(['/ask/write', '/ask/mine'])('allows the public question view %s', async path => {
  const response = await proxy(new NextRequest('http://localhost' + path))
  expect(response.headers.get('x-middleware-next')).toBe('1')
})
