import {directPortalEnabled} from '@/lib/direct-portal'
import { portalRoute, siteFor, pathTab, requestOrigin, siteOrigin } from '@/lib/portal-urls'
import { createServerClient } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'

export async function proxy(request: NextRequest) {
  // These routes verify their own signatures or secrets and must work without a browser session.
  const pathname = request.nextUrl.pathname
  if (process.env.NODE_ENV === 'development' && /^edunote[.]localhost(?::[0-9]+)?$/.test(request.headers.get('host') ?? '')) {
    const target = pathname === '/' ? '/teacher' : pathname === '/login' ? '/ask/mine' : null
    if (target) {
      const url = request.nextUrl.clone()
      url.pathname = target
      return NextResponse.rewrite(url)
    }
  }
  const site=siteFor(requestOrigin(request))
  if(site==='admin'&&request.method==='GET'&&/^\/share\/[a-f0-9-]{36}$/i.test(pathname)){
    const to=new URL(siteOrigin('parent',requestOrigin(request))!)
    to.pathname=directPortalEnabled?'/login':pathname
    if(!directPortalEnabled)to.search=request.nextUrl.search
    return NextResponse.redirect(to)
  }
  if(directPortalEnabled&&site==='parent'&&request.method==='GET'&&/^\/share\/[a-f0-9-]{36}$/i.test(pathname)){
    return NextResponse.redirect(new URL('/login',requestOrigin(request)))
  }
  const target=site&&portalRoute(site,pathname)
  if(site&&target&&site!=='admin'){
    const next=request.nextUrl.clone()
    next.pathname=target
    if(site==='homepage'){
      if(pathname==='/login'){
        next.pathname='/ask'
        next.searchParams.set('view','mine')
      }else if(target==='/ask')next.searchParams.set('view',pathname.slice(5))
    }else{
      next.searchParams.set('tab',pathTab(site,pathname)??'home')
    }
    return NextResponse.rewrite(next)
  }
  if(site==='admin'&&pathname==='/account'){
    const next=request.nextUrl.clone()
    next.pathname='/course/account'
    return NextResponse.rewrite(next)
  }
  const joinQuery=request.nextUrl.searchParams
  if(request.method==='GET' && /^\/api\/auth\/(course|kakao)\/login$/.test(pathname)
      && !joinQuery.has('reviewed') && joinQuery.has('invite') && !joinQuery.has('intent') && !joinQuery.has('role')){
    const target=new URL('/join',requestOrigin(request))
    for(const code of joinQuery.getAll('invite'))target.searchParams.append('invite',code)
    const response=NextResponse.redirect(target)
    response.headers.set('Referrer-Policy','no-referrer')
    response.headers.set('Cache-Control','private, no-store')
    return response
  }
  // The public walkthrough contains only local, fictional data.
  if (pathname === '/guide' && (request.method === 'GET' || request.method === 'HEAD')) {
    return NextResponse.next({request})
  }
  if((pathname==='/join'&&['GET','HEAD'].includes(request.method)) ||
    (pathname==='/join/class'&&['GET','HEAD','POST'].includes(request.method))){
    const res=NextResponse.next({request})
    res.headers.set('Referrer-Policy','no-referrer')
    res.headers.set('Cache-Control','private, no-store')
    return res
  }
  // Student tasks check their own sessions. Avoid a second staff auth round trip.
  if (request.method === 'GET' && (pathname === '/course' || pathname.startsWith('/course/task/'))) {
    return NextResponse.next({request})
  }
  const question = /^\/api\/homepage\/questions\/[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}(\/withdraw)?$/.exec(pathname)
  // These endpoints validate their own question session, independently of staff auth.
  if (
    ((/^\/ask(?:\/(?:privacy|write|mine))?$/.test(pathname)) && ['GET', 'HEAD'].includes(request.method)) ||
    (pathname === '/api/homepage/questions' && ['GET', 'POST'].includes(request.method)) ||
    (question && request.method === (question[1] ? 'POST' : 'DELETE')) ||
    (pathname === '/api/homepage/maintenance' && request.method === 'GET') ||
    (pathname === '/api/homepage/logout' && request.method === 'POST')
  ) return NextResponse.next({request})
  // Standalone homepage preview uses the same public CSS and font as Pages.
  if (['/homepage-view/site.css', '/homepage-view/PretendardVariable.woff2'].includes(pathname) &&
      ['GET', 'HEAD'].includes(request.method)) return NextResponse.next({ request })
  if (pathname === '/teacher' || pathname.startsWith('/teacher/')) {
    const publicPage = /^\/teacher(?:\/ask-status)?\/?$/.test(pathname)
    if (!publicPage) return new NextResponse(null, { status: 404 })
    return NextResponse.next({ request })
  }
  // OAuth validates its own login state. Do not refresh a staff session here.
  if (['GET','HEAD'].includes(request.method) && /^\/api\/auth\/ask\/(?:login|callback)$/.test(pathname)) {
    return NextResponse.next({ request })
  }
  if (request.method === 'GET' && /^\/api\/auth\/(course|kakao)\/(login|callback)$/.test(pathname)) {
    return NextResponse.next({ request })
  }
  // Authenticated by Kakao or the scheduler. Never redirect a provider to staff login.
  if ((pathname === '/api/webhooks/kakao-unlink' && ['GET', 'POST'].includes(request.method)) ||
      (pathname === '/api/cron/kakao-unlink' && request.method === 'GET')) {
    return NextResponse.next({ request })
  }
  if (pathname === '/api/cron/talk-reviews' && request.method==='POST')return NextResponse.next({request})
  if (pathname === '/api/webhooks/sentry-alert' || pathname === '/api/cron/kakao-alerts') {
    return NextResponse.next({ request })
  }
  // This POST route verifies getUser itself and refreshes cookies in its Route
  // Handler, then checks approved-teacher ownership inside the write transaction.
  // Do not verify the same session twice or trust forwarded identity headers.
  if (request.method === 'POST' && /^\/api\/weeks\/[0-9a-f-]{36}\/grade\/?$/i.test(request.nextUrl.pathname)) {
    return NextResponse.next({ request })
  }

  let supabaseResponse = NextResponse.next({ request })

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll()
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value)
          )
          supabaseResponse = NextResponse.next({ request })
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options)
          )
        },
      },
    }
  )

  const {
    data: { user },
  } = await supabase.auth.getUser()

  // 공개 경로: /login, /signup, 학생/학부모 공유 링크
  const isPublic =
    pathname === '/course' || pathname.startsWith('/course/') ||
    pathname.startsWith('/login') ||
    pathname.startsWith('/signup') ||
    pathname.startsWith('/share') ||
    pathname.startsWith('/report-cards') ||
    pathname.startsWith('/mock-exam-reports') ||
    pathname.startsWith('/api/auth') ||
    pathname.startsWith('/api/share') ||
    pathname.startsWith('/api/cron')

  if (!user && !isPublic) {
    const url = request.nextUrl.clone()
    url.pathname = '/login'
    return NextResponse.redirect(url)
  }

  if(user?.app_metadata?.assistant && !isPublic && !pathname.startsWith('/api/')){
    return NextResponse.redirect(new URL('/course/manage?role=assistant',requestOrigin(request)))
  }
  if (user && (pathname === '/login' || pathname === '/signup')) {
    const url = request.nextUrl.clone()
    if(user.app_metadata?.assistant)return NextResponse.redirect(new URL('/course/manage?role=assistant',requestOrigin(request)))
    url.pathname = '/dashboard'
    return NextResponse.redirect(url)
  }

  if(site==='admin'&&user&&pathname==='/'){
    const next=request.nextUrl.clone()
    next.pathname='/dashboard'
    const response=NextResponse.rewrite(next)
    for(const cookie of supabaseResponse.cookies.getAll())response.cookies.set(cookie)
    return response
  }
  if(pathname.startsWith('/portal-preview/')){
    if(request.method!=='GET'&&request.method!=='HEAD')return new NextResponse(null,{status:405})
    supabaseResponse.headers.set('Cache-Control','private, no-store')
    supabaseResponse.headers.set('Referrer-Policy','no-referrer')
    supabaseResponse.headers.set('Content-Security-Policy',"connect-src 'none'; form-action 'none'; frame-src 'none'; frame-ancestors 'none'")
  }
  return supabaseResponse
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)',
  ],
}
