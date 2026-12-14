// Never store student reports, answers or authenticated responses in a cache.
const worker=`
self.addEventListener('fetch', event => {
  const request = event.request
  const url = new URL(request.url)
  if (request.method !== 'GET' || request.mode !== 'navigate' ||
      url.origin !== self.location.origin ||
      !/^\\/course(?:\\/|$)/.test(url.pathname) || url.pathname.startsWith('/course/manage')) return
  event.respondWith(fetch(request).catch(() => new Response(
    '<!doctype html><html lang="ko"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>에듀노트</title><main style="font:16px system-ui;padding:12vw 6vw"><h2>인터넷 연결을 확인해 주세요</h2><p>시험과 학습 기록은 온라인에서 확인할 수 있어요.</p><a href="/course">학습관 다시 열기</a></main></html>',
    {status:503, headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'}}
  )))
})
`

export function GET(){
  return new Response(worker,{headers:{
    'Content-Type':'application/javascript; charset=utf-8',
    'Service-Worker-Allowed':'/course',
    'Cache-Control':'no-cache',
    'X-Content-Type-Options':'nosniff',
  }})
}
