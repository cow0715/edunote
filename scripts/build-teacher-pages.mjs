import { buildSync } from 'esbuild'
import { mkdirSync, copyFileSync, writeFileSync } from 'node:fs'

const path = 'src/components/homepage'
const dir = 'tmp/teacher-pages/dist'
const key = process.env.HOMEPAGE_PUBLISHABLE_KEY
if (!key?.startsWith('sb_publishable_')) throw new Error('Missing public key')
const origin = 'https://rjaawwrcgegfjtiztsou.supabase.co'
mkdirSync(dir, { recursive:true })
const fonts = 'public/homepage-view/'
copyFileSync(fonts + 'site.css', dir + '/site.css')
copyFileSync(fonts + 'PretendardVariable.woff2', dir + '/PretendardVariable.woff2')
copyFileSync(fonts + 'LICENSE.txt', dir + '/Pretendard-LICENSE.txt')
buildSync({
  entryPoints: [path + '/studio/public.tsx'], bundle:true, minify:true, jsx:'automatic',
  outfile:dir + '/site.js', platform:'browser', target:'es2022',
  define:{
    'process.env.HOMEPAGE_REST_URL':JSON.stringify(origin + '/rest/v1'),
    'process.env.HOMEPAGE_PUBLISHABLE_KEY':JSON.stringify(key),
  },
})
for (const name of ['syntax.webp', 'collection.webp']) copyFileSync(path + '/' + name, dir + '/' + name)
writeFileSync(dir + '/index.html', `<!doctype html>
<html lang="ko"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>추지혜 영어</title><meta name="description" content="추지혜 선생님의 수능 영어 커리큘럼과 지역별 출강 시간표, 수강 상담 안내">
<meta property="og:title" content="추지혜 영어"><meta property="og:description" content="수능 영어 강의 안내 및 수강 상담">
<link rel="preload" href="/PretendardVariable.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="/site.css"><script defer src="/site.js"></script></head>
<body><div id="home"><main class="hp-site hp-wait"><strong>추지혜 영어</strong><h1>수능 영어</h1><p id="notice">강의 안내를 불러오고 있습니다.</p></main></div></body></html>`)
writeFileSync(dir + '/404.html', '<!doctype html><html lang="ko"><meta charset="utf-8"><title>추지혜 영어</title><a href="/">강의 안내로 돌아가기</a></html>')
writeFileSync(dir + '/_headers', `/*
  Content-Security-Policy: default-src 'self'; connect-src ${origin}; img-src 'self' data: blob:; frame-src https://www.youtube-nocookie.com; frame-ancestors 'none'; object-src 'none'; base-uri 'none'
  Referrer-Policy: no-referrer
  X-Content-Type-Options: nosniff
  Cache-Control: no-cache
`)
