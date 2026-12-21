import { createServerClient } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'

export async function proxy(request: NextRequest) {
  const pathname = request.nextUrl.pathname
  if (process.env.NODE_ENV === 'development' && /^edunote[.]localhost(?::[0-9]+)?$/.test(request.headers.get('host') ?? '')) {
    const target = pathname === '/' ? '/teacher' : pathname === '/login' ? '/ask/mine' : null
    if (target) {
      const url = request.nextUrl.clone()
      url.pathname = target
      return NextResponse.rewrite(url)
    }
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
    const localPreview = process.env.NODE_ENV === 'development' &&
      /^\/teacher\/(?:manage|samples\/[a-z0-9-]+)\/?$/.test(pathname)
    if (!publicPage && !localPreview) return new NextResponse(null, { status: 404 })
    return NextResponse.next({ request })
  }
  // These routes verify their own signatures or secrets and must work without a browser session.
  if (pathname === '/api/webhooks/sentry-alert' || pathname === '/api/cron/kakao-alerts') {
    return NextResponse.next({ request })
  }
  // This POST route verifies getUser itself and refreshes cookies in its Route
  // Handler, then checks approved-teacher ownership inside the write transaction.
  // Do not verify the same session twice or trust forwarded identity headers.
  if (request.method === 'POST' && /^\/api\/weeks\/[0-9a-f-]{36}\/grade\/?$/i.test(request.nextUrl.pathname)) {
    return NextResponse.next({ request })
  }

  if (process.env.NODE_ENV === 'development' && request.nextUrl.pathname === '/dev/exam-student-confirm') return NextResponse.next({request})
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
    pathname.startsWith('/api/cron') ||
    // 개발용 디자인 확인 페이지는 로컬 개발에서만 로그인 없이 연다.
    (process.env.NODE_ENV === 'development' && (
      pathname.startsWith('/dev/vocab-print-preview') || pathname.startsWith('/dev/share-design')
    ))

  if (!user && !isPublic) {
    const url = request.nextUrl.clone()
    url.pathname = '/login'
    return NextResponse.redirect(url)
  }

  if (user && (pathname === '/login' || pathname === '/signup')) {
    const url = request.nextUrl.clone()
    url.pathname = '/dashboard'
    return NextResponse.redirect(url)
  }

  return supabaseResponse
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)',
  ],
}
