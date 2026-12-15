// @vitest-environment jsdom
import { fireEvent, screen } from '@testing-library/dom'
import { afterEach, expect, it, vi } from 'vitest'
import { block } from '@/components/homepage/studio/model'

afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

// Exercise the standalone Pages entry, without production credentials or network access.
it('keeps public files and answers independent from question login when returning to Pages', async () => {
  const base = 'https://storage.example.test'
  const gate = 'https://app.example.test/teacher/ask-status'
  vi.stubEnv('HOMEPAGE_REST_URL', base + '/rest/v1')
  vi.stubEnv('HOMEPAGE_PUBLISHABLE_KEY', 'sb_publishable_offline_fixture')
  vi.stubEnv('HOMEPAGE_ASK_STATUS_URL', gate)
  document.body.innerHTML = '<div id="homepage-root"><p id="notice"></p></div>'

  const id = '12345678-1234-1234-1234-123456789abc'
  const body = {
    brand:'테스트 영어', channel:'', phones:'',
    blocks:[
      { ...block('cover','겨울 강좌','',id+'.webp','교재'), section:'banner' },
      { ...block('file','공개 연습지'), section:'resource', fields:{file:id+'.pdf'} },
    ],
  }
  const answer = {id:'one', title:'강의 일정 질문', category:'수업', body:'개강일은 언제인가요?', answer:'1월입니다.'}
  let resolveStatus!: (res: Response) => void
  const delayed = new Promise<Response>(resolve => { resolveStatus = resolve })
  const status = vi.fn()
    .mockResolvedValueOnce(Response.json({status:'ready'}))
    .mockReturnValueOnce(delayed)
    .mockRejectedValueOnce(new Error('unreachable'))
  const files: RequestInit[] = []
  let refreshes = 0
  const reload = vi.fn()
  vi.stubGlobal('location', {...window.location, reload})
  let revision = 'original'
  let checks = 0
  const fetchFixture = vi.fn(async (input: string | URL, options: RequestInit) => {
    const url = String(input)
    if (url === gate) return status()
    if (url.startsWith(base + '/rest/v1/homepage_document?')) {
      expect(options).toMatchObject({credentials:'omit', cache:'no-store'})
      if (new URL(url).searchParams.get('select') === 'revision') {
        checks++
        if (checks === 2) return new Response(null, {status:503})
        return Response.json([{revision}])
      }
      return Response.json([{body, revision}])
    }
    if (url === base + '/rest/v1/rpc/homepage_answers') {
      refreshes++
      return Response.json([{...answer,title:answer.title + refreshes}])
    }
    if (url.startsWith(base + '/storage/v1/object/authenticated/homepage-')) {
      files.push(options)
      return new Response(null,{status:403})
    }
    throw new Error('Unexpected request')
  })
  vi.stubGlobal('fetch',fetchFixture)
  await import('@/components/homepage/studio/public')
  await screen.findByRole('link',{name:'질문하기'})
  expect(screen.getByRole('link',{name:'내 질문'})).toBeTruthy()
  expect.soft(document.title).toBe('테스트 영어 | 수능 영어 강의 안내')

  const back = () => window.dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true}))
  back()
  document.dispatchEvent(new Event('visibilitychange'))
  await screen.findByText('강의 일정 질문2')
  expect.soft(screen.queryByRole('link',{name:'질문하기'})).toBeNull()
  resolveStatus(Response.json({status:'paused'}))
  await screen.findByText('지금은 새 질문을 받지 않습니다.')
  expect(screen.getByRole('link',{name:'내 질문'})).toBeTruthy()

  back()
  await screen.findByText('강의 일정 질문3')
  expect(screen.queryByRole('link',{name:'내 질문'})).toBeNull()
  expect.soft(screen.queryByRole('link',{name:'질문하기'})).toBeNull()
  expect(screen.queryByText('강의 일정 질문2')).toBeNull()
  expect(status).toHaveBeenCalledTimes(3)
  for (const [url, init] of fetchFixture.mock.calls) {
    if (url !== gate) continue
    expect(init.credentials).toBe('omit')
    expect(init.headers).toBeUndefined()
  }

  fireEvent.click(screen.getByRole('button',{name:'공개 연습지 다운로드'}))
  await screen.findByRole('button',{name:'공개 연습지 다시 다운로드'})
  expect(files).toHaveLength(2)
  for (const init of files) expect(init).toMatchObject({cache:'no-store',credentials:'omit'})

  expect(checks).toBe(2)
  expect(reload).not.toHaveBeenCalled()
  revision = 'withdrawn'
  back()
  await vi.waitFor(() => expect(reload).toHaveBeenCalledTimes(1))
})
