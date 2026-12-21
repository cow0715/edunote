import { readFile } from 'node:fs/promises'
import { runInNewContext } from 'node:vm'
import { expect, it, vi } from 'vitest'
import { GET } from '@/app/course/sw.js/route'

it('keeps the student shortcut on 내 수업 without including an account link', async () => {
  const manifest = JSON.parse(await readFile('public/course/student.webmanifest', 'utf8'))
  expect(manifest).toMatchObject({ short_name: '내 수업', scope: '/course', start_url: '/course' })
})

it('passes private board requests through and serves only a generic offline page for course navigation', async () => {
  const origin = 'https://example.org'
  const fetch = vi.fn().mockRejectedValue(new Error('offline'))
  const respondWith = vi.fn()
  const addEventListener = vi.fn()
  const script = GET()
  expect(script.headers.get('Service-Worker-Allowed')).toBe('/course')
  runInNewContext(await script.text(), { self: { addEventListener, location: { origin } }, URL, Response, fetch })
  const handle = addEventListener.mock.calls.find(([type]) => type === 'fetch')![1]
  for (const base of ['/api/share/board', '/api/share/child/board']) {
    for (const path of [base, base + '/winter/file', base + '/winter/image-0']) {
      for (const mode of ['navigate', 'cors', 'no-cors']) {
        handle({ request: { method: 'GET', mode, url: origin + path }, respondWith })
      }
    }
  }
  expect(respondWith).not.toHaveBeenCalled()
  expect(fetch).not.toHaveBeenCalled()
  handle({ request: { method: 'GET', mode: 'navigate', url: origin + '/course?notice=mock' }, respondWith })
  const offline: Response = await respondWith.mock.calls[0][0]
  expect(offline.status).toBe(503)
  expect(offline.headers.get('Cache-Control')).toBe('no-store')
  expect(await offline.text()).toContain('<a href="/course">내 수업 다시 열기</a>')
})
