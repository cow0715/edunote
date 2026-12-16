// Never store student reports, answers or authenticated responses in a cache.
const worker=`
self.addEventListener('fetch', event => {
  const request = event.request
  const url = new URL(request.url)
  if (request.method !== 'GET' || request.mode !== 'navigate' ||
      url.origin !== self.location.origin ||
      !/^\\/course(?:\\/|$)/.test(url.pathname) || url.pathname.startsWith('/course/manage')) return
  event.respondWith(fetch(request).catch(() => new Response(
    '<!doctype html><html lang="ko"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>내 수업 · 에듀노트</title><style>body{margin:0;background:#fff;color:#191f28;font:16px/1.5 system-ui;word-break:keep-all}main{max-width:390px;margin:auto;padding:12vh 20px}h1{font-size:22px}a{display:grid;place-items:center;min-height:48px;border-radius:12px;background:#1b64da;color:#fff;font-weight:700;text-decoration:none}@media(prefers-color-scheme:dark){body{background:#17171c;color:#e5e8eb}}</style><main><h1>인터넷 연결을 확인해 주세요</h1><p>시험과 학습 기록은 온라인에서 확인할 수 있어요.</p><a href="/course">내 수업 다시 열기</a></main></html>',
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
