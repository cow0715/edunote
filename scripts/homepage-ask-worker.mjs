const site = 'https://chujihye.com'
const server = 'https://admin.chujihye.com'

const worker = {
  async fetch(request) {
    const { origin, pathname: path, search } = new URL(request.url)
    const { method } = request
    const read = method === 'GET' || method === 'HEAD'
    const asset = /^\/_next\/static\/[a-zA-Z0-9_./%()[\]@~-]+\.(js|css|woff2|png|svg)$/.test(path) && !/%(?!5[bBdD]|40|28|29)/.test(path)
    const list = path === '/api/homepage/questions'
    const item = /^\/api\/homepage\/questions\/[a-f0-9-]{36}(\/withdraw)?$/i.test(path)
    const auth = path === '/api/auth/ask/login' || path === '/api/auth/ask/callback'
    const allowed = read ? asset || list || auth || ['/ask','/ask/write','/ask/mine','/ask/privacy','/teacher/ask-status'].includes(path)
      : method === 'POST' ? list || path === '/api/homepage/logout' || (item && path.endsWith('/withdraw'))
      : method === 'DELETE' && item && !path.endsWith('/withdraw')
    if (origin !== site || !allowed) return new Response(null, {status:404})
    const headers = new Headers()
    if (read && path.startsWith('/ask')) {
      for (const key of ['rsc','next-router-state-tree','next-router-prefetch','next-router-segment-prefetch','next-url']) {
        if (request.headers.has(key)) headers.set(key, request.headers.get(key))
      }
    }
    if (!read) {
      if (request.headers.get('origin') !== site || request.headers.get('x-homepage') !== 'ask') return new Response(null,{status:403})
      for (const key of ['origin','content-type','x-homepage','x-ask-nonce']) {
        if (request.headers.has(key)) headers.set(key, request.headers.get(key))
      }
    }
    if (!asset) {
      const cookies = (request.headers.get('cookie') || '').split(/;\s*/).filter(c => /^edunote_ask(?:_oauth_[\w-]{43})?=[\w-]{43}$/.test(c))
      if (cookies.length) headers.set('cookie', cookies.join('; '))
    }
    const response = await fetch(server + path + search, {method, headers, body:request.body, redirect:'manual'})
    if (asset && response.status === 200) return response
    const out = new Headers({'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer','X-Robots-Tag':'noindex','X-Frame-Options':'DENY','X-Content-Type-Options':'nosniff'})
    if (response.headers.has('content-type')) out.set('content-type', response.headers.get('content-type'))
    const location = response.headers.get('location')
    if (location) {
      const url = new URL(location,site)
      if (!auth || !((url.origin === site && ['/ask/mine','/ask/write'].includes(url.pathname)) ||
        (url.origin === 'https://kauth.kakao.com' && url.pathname === '/oauth/authorize' && url.searchParams.get('redirect_uri') === site+'/api/auth/ask/callback'))) return new Response(null,{status:502})
      out.set('location',url.href)
    }
    const jar = response.headers.getSetCookie?.() ?? response.headers.getAll('Set-Cookie')
    for (const cookie of jar) if (/^edunote_ask(?:_oauth_[\w-]{43})?=/.test(cookie)) out.append('Set-Cookie',cookie)
    return new Response(response.body,{status:response.status, headers:out})
  }
}


export default worker
