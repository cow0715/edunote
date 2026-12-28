import { readFileSync } from 'node:fs'
import { onlyPages } from '../../scripts/ignore-homepage-build.mjs'
import { beforeAll, expect, it } from 'vitest'
import { buildTeacherPages, launchFiles, prelaunchFiles } from '../../scripts/build-teacher-pages.mjs'

const canonical = 'https://chujihye.com/'
const fixture = 'sb_publishable_offline_fixture'
let pages: ReturnType<typeof buildTeacherPages>

beforeAll(() => {
  pages = buildTeacherPages(fixture)
}, 60_000)

it('only accepts a single Supabase publishable key', () => {
  for (const key of ['', 'sb_secret_fixture', 'sb_publishable_', fixture + ' sb_secret_bad', fixture + '\n']) {
    expect(() => buildTeacherPages(key)).toThrow(/public Supabase key/)
  }
})

it('ships a Korean social card at the absolute URL named in the initial HTML', () => {
  const html = pages['index.html'].toString()
  expect(html).toContain('<html lang="ko">')
  expect(html).toContain('<link rel="canonical" href="' + canonical + '">')
  expect(html).toContain('property="og:url" content="' + canonical + '"')
  expect(html).toContain('property="og:image" content="' + canonical + 'share.png"')
  expect(html).toContain('name="twitter:image" content="' + canonical + 'share.png"')
  expect(html).toContain('property="og:locale" content="ko_KR"')
  expect(html).toContain('href="/book.svg"')
  expect(html).toContain('property="og:title" content="추지혜 영어 | 수능 영어 시간표와 수업 안내"')
  expect(html).toContain('property="og:image:secure_url" content="' + canonical + 'share.png"')
  expect(pages['collection-small.webp'].length).toBeLessThan(pages['collection.webp'].length / 2)
  const png = Buffer.from(pages['share.png'])
  expect(png.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a')
  for (const [dimension, offset, expected] of [['width', 16, 1200], ['height', 20, 630]] as const) {
    expect(png.readUInt32BE(offset)).toBe(expected)
    expect(html).toContain('property="og:image:' + dimension + '" content="' + expected + '"')
  }
})

it('serves the chat artwork locally and leaves login on the question page', () => {
  const png = Buffer.from(pages['kakao-consult.png'])
  expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([188, 84])
  expect(pages['site.css'].toString()).toContain('url(./kakao-consult.png)')
  expect(pages['kakao-login.png']).toBeUndefined()
})

it('only lists the canonical homepage for crawlers', () => {
  expect(pages['robots.txt']).toContain('Sitemap: ' + canonical + 'sitemap.xml')
  expect(pages['sitemap.xml'].toString().match(/<loc>.*?<\/loc>/g)).toEqual(['<loc>' + canonical + '</loc>'])
  expect(pages['404.html']).toContain('name="robots" content="noindex"')
  expect(pages['index.html']).not.toMatch(/\/teacher\/manage|noindex|127\.0\.0\.1|localhost|demo=1/)
})

it('excludes demo posts, management, private boards and their credentials from Pages', () => {
  expect(Object.keys(pages).sort()).toEqual([
    '404.html', 'Pretendard-LICENSE.txt', 'PretendardVariable.woff2', '_headers', 'book.svg',
    'collection-small.webp', 'collection.webp', 'index.html', 'kakao-consult.png', 'lesson.webp', 'portrait.webp', 'preview.html', 'preview.js', 'robots.txt', 'share.png', 'site.css', 'site.js', 'sitemap.xml', 'syntax.webp',
  ].sort())
  expect(Object.keys(pages).some(name => name.startsWith('sample-'))).toBe(false)
  const js = pages['site.js'].toString()
  expect(js).toContain(fixture)
  expect(js).toContain('/homepage_document?kind=eq.public')
  expect(js).not.toMatch(/2026\.12\.10|schedule\.csv|resource-monday|sample-syntax|\/teacher\/manage|\/api\/share\/|homepage_course_post|sb_secret_|save_homepage/)
  expect(pages._headers).toMatch(/connect-src https:\/\/[a-z]+\.supabase\.co https:\/\/chujihye\.com\/teacher\/ask-status;/)
  expect(pages._headers).toContain("frame-ancestors 'none'")
})

it('skips the app build for public presentation changes only', () => {
  const site = 'src/components/homepage/studio/site.tsx'
  expect(onlyPages([site, 'public/homepage-view/site.css'])).toBe(true)
  expect(onlyPages(['tests/unit/homepage-pages.test.ts'])).toBe(true)
  for (const path of [
    'src/components/homepage/studio/editor.tsx', 'src/components/homepage/studio/model.ts',
    'src/app/share/page.tsx', 'src/app/course/page.tsx', 'src/proxy.ts',
    'package-lock.json', 'vercel.json', 'src/app/api/homepage/questions/route.ts',
  ]) expect(onlyPages([site, path])).toBe(false)
  expect(onlyPages([])).toBe(false)
})

it('keeps Git history available for the Vercel build decision', () => {
  expect(readFileSync('.vercelignore', 'utf8').split(/\r?\n/)).not.toContain('.git/')
  expect(onlyPages(['.vercelignore'])).toBe(false)
  expect(onlyPages(['public/homepage-view/collection-small.webp'])).toBe(true)
})

it('limits the draft frame to the dashboard and ships no database key in it', () => {
  expect(pages['preview.html']).toContain('noindex')
  expect(pages['preview.js'].toString()).not.toContain(fixture)
  expect(pages._headers).toContain("/preview\n  Content-Security-Policy: frame-ancestors https://admin.chujihye.com; connect-src 'none'")
  expect(pages._headers).toContain("/\n  Content-Security-Policy: frame-ancestors 'none'")
})

it('keeps the prelaunch site offline and the draft frame independent', () => {
  const html = '<head><title>시안</title><meta property="og:description" content="검토용 시안">' +
    '<link href="https://feedback-2027.chujihye.pages.dev/teacher/season/social.png"></head>'
  const review = { 'index.html':html, 'teacher.html':html, 'site.js':'offline', 'site.css':'season', 'robots.txt':'Disallow: /' }
  const files = prelaunchFiles(pages, review)
  expect(files['index.html']).toContain(canonical + 'teacher/season/social.png')
  expect(files['teacher.html']).toBe(files['index.html'])
  expect(files['index.html']).toContain('<title>추지혜 영어 | 출제자의 시선</title>')
  expect(files['index.html']).toContain('<meta name="description" content="전국연합학력평가 고3 출제위원 출신 추지혜의 수능 영어.')
  expect(files['index.html']).toContain('<meta property="og:description" content="마포·목동·성북 고3 수능 영어 정규반 · 연간 커리큘럼과 학원별 시간표">')
  expect(files['index.html']).not.toContain('시안')
  expect(files['site.css']).toBe('season')
  expect(files['preview.html']).toContain('/preview.css')
  expect(files['preview.css']).toEqual(pages['site.css'])
  expect(files._headers).toContain("connect-src 'none'")
  expect(files._headers).toContain('X-Robots-Tag: noindex')
  expect(files._headers).toContain('frame-ancestors https://admin.chujihye.com')
  expect(() => prelaunchFiles(pages,{...review,'site.js':'supabase'})).toThrow()
})

it('publishes searchable standalone enrollment pages and leaves drafts out of search', () => {
  const html = '<html lang="ko"><head><title>시안</title><meta name="robots" content="noindex"><link rel="stylesheet" href="/site.css"></head>' +
    '<body><div id="root"></div></body></html>'
  const files = launchFiles(pages, { 'index.html':html, 'teacher.html':html, 'site.js':'offline' })
  expect(files['site.css']).toContain('.jhe .seasonBoard .return')
  expect(files['site.css']).toContain('.jhe .seasonBoard .boardDownload')
  expect(files['site.css']).not.toContain("'use client'")
  expect(files['site.js']).toContain('extraFiles')
  expect(files['site.js']).toContain('extraLinks')
  expect(files['index.html']).toContain('<h1><span>수능 영어</span><em>출제자의 시선</em></h1>')
  expect(files['index.html']).toContain('<meta name="naver-site-verification" content="e3db5a33472f4acca05cf7469d34bbe199e9c1b1">')
  expect(files['academies.html']).not.toContain('naver-site-verification')
  expect(files['consult.html']).toMatch(/href="\/site\.css\?v=[a-f0-9]{12}"/)
  expect(files['consult.html']).toContain('href="https://pf.kakao.com/_LxcdDX/chat"')
  for (const phone of ['0232731144','0220618500','029296833']) {
    expect(files['consult.html']).toContain('href="tel:'+phone+'"')
  }
  const scheduleHtml = files['academies.html'].toString().replaceAll('<!-- -->', '')
  expect(scheduleHtml).toContain('12월 26일 개강')
  expect(scheduleHtml).toContain('1월 1일 개강')
  expect(files['index.html']).not.toMatch(/개강일은 예시|지문에서 x|noindex/)
  expect(files['books.html']).toContain('book_s4_practice.png')
  expect(files['method.html']).toContain('tabindex="-1">f(x) 독해</h1>')
  expect(files['index.html']).not.toContain('id="schedule"')
  for (const [path,title] of [['notices','공지사항'],['replay','복습 영상'],['resources','자료실'],['qna','Q&A']]) {
    expect(files[path+'.html']).toContain('tabindex="-1">'+title.replaceAll('&','&amp;')+'</h1>')
    expect(files[path+'.html']).toContain('noindex')
  }
  expect(files['site.js']).toContain('/homepage_document?kind=eq.public')
  expect(files['site.js']).toContain('/rpc/homepage_answers')
  for (const view of ['write','mine']) expect(files['site.js']).toContain('https://chujihye.com/ask/'+view)
  expect(files['site.js']).not.toContain('/teacher/ask-status')
  expect(files['site.js']).not.toMatch(/시안용 예시|example-0|save_homepage|sb_secret_/)
  expect(files['_headers']).toContain('connect-src https://')
  expect(files['greeting.html']).toContain('추지혜입니다.</span>')
  expect(files['greeting.html']).toContain('2027년 11월 18일')
  expect(files['greeting.html']).toContain('평가문제집 집필\u00a0등')
  expect(files['method.html']).toContain('지문에서 x')
  expect(files['method.html']).not.toContain('관광 산업')
  expect(files['method.html']).toContain('aria-label="유튜브 채널(새 창)"')
  expect(files['privacy.html']).not.toContain('검토용 초안')
  for(const term of ['학생·학부모 회원가입','카카오계정 전화번호(필수)','조교 계정 관리','강사·조교 로그인에서는 카카오계정 전화번호를 요청하지 않습니다'])expect(files['privacy.html']).toContain(term)
  for (const term of ['최종 수강 종료 후 최대 30일', '발송 후 최대 90일', '추지혜 대표가 매일', '직접 운영하는 개인정보처리자', '사진만 삭제', '솔라피 주식회사', 'CLOVA OCR', 'Claude API', '싱가포르', '국외 이전']) {
    expect(files['privacy.html']).toContain(term)
  }
  expect(files['teacher.html']).toContain('noindex')
  expect(files['teacher.html']).toContain('<body class="teacher-site">')
  expect(files['teacher.html']).toContain('aria-busy="true"')
  expect(files['teacher.html']).not.toContain('hero wrap')
  expect(files['robots.txt']).not.toContain('Disallow: /')
  expect(files['_headers'].toString().split('\n/')[0]).not.toContain('X-Robots-Tag')
  expect(files['_headers']).toContain('/privacy\n  X-Robots-Tag: noindex')
  expect(files['sitemap.xml']).toContain(canonical + 'books</loc>')
  expect(files['sitemap.xml']).not.toMatch(/privacy|preview|teacher/)
  expect(onlyPages(['src/components/homepage/revision/season.tsx', 'public/homepage-view/revision/book_eye.png'])).toBe(true)
})
