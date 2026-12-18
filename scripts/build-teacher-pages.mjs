import { execFileSync, spawnSync } from 'node:child_process'
import { buildSync } from 'esbuild'
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { dirname, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const dir = 'tmp/teacher-pages/dist'
const site = 'https://chujihye.pages.dev/'
const origin = 'https://rjaawwrcgegfjtiztsou.supabase.co'
const app = 'https://edunote-psi.vercel.app'
const askStatusUrl = app + '/teacher/ask-status'
const brand = '추지혜 영어'
const title = brand + ' | 수능 영어 강의 안내'
const description = '지역별 시간표 · 연간 커리큘럼 · 교재 · 수강 문의'
const assets = {
  'sample-syntax.html':'public/homepage-view/sample-syntax.html',
  'sample-blank.html':'public/homepage-view/sample-blank.html',
  'sample-order.html':'public/homepage-view/sample-order.html',
  'sample-vocab.csv':'public/homepage-view/sample-vocab.csv',
  'sample-review.csv':'public/homepage-view/sample-review.csv',
  'sample-schedule.csv':'public/homepage-view/sample-schedule.csv',
  'portrait.webp':'src/components/homepage/portrait.webp',
  'lesson.webp':'src/components/homepage/lesson.webp',
  'site.css': 'public/homepage-view/site.css',
  'kakao-consult.png': 'public/homepage-view/kakao-consult.png',
  'PretendardVariable.woff2': 'public/homepage-view/PretendardVariable.woff2',
  'Pretendard-LICENSE.txt': 'public/homepage-view/LICENSE.txt',
  'book.svg': 'public/teacher/book.svg',
  'collection-small.webp': 'public/homepage-view/collection-small.webp',
  'share.png': 'public/teacher/share.png',
  'syntax.webp': 'src/components/homepage/syntax.webp',
  'collection.webp': 'src/components/homepage/collection.webp',
}

const html = `<!doctype html>
<html lang="ko"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title}</title>
<meta name="description" content="${description}">
<link rel="canonical" href="${site}">
<link rel="icon" type="image/svg+xml" href="/book.svg">
<meta property="og:type" content="website">
<meta property="og:locale" content="ko_KR">
<meta property="og:site_name" content="${brand}">
<meta property="og:url" content="${site}">
<meta property="og:title" content="${brand} | 수능 영어 시간표와 수업 안내">
<meta property="og:description" content="${description}">
<meta property="og:image" content="${site}share.png">
<meta property="og:image:secure_url" content="${site}share.png">
<meta property="og:image:type" content="image/png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="${title}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${title}">
<meta name="twitter:description" content="${description}">
<meta name="twitter:image" content="${site}share.png">
<meta name="twitter:image:alt" content="${title}">
<link rel="preconnect" href="${origin}" crossorigin>
<link rel="preload" href="/PretendardVariable.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="/site.css"><script defer src="/site.js"></script></head>
<body><div id="homepage-root"><main class="hp-site hp-wait"><p id="notice" role="status"></p>
<noscript><h1>${brand}</h1><p>${description}</p>수업 일정을 보려면 자바스크립트를 켜 주세요.
<footer>상호명 추에이펙스 · 대표자 추지혜 · 사업자등록번호 749-16-02797 · 브랜드명 추지혜영어</footer></noscript>
</main></div></body></html>`

// Only the public homepage is a crawlable page. Hashes are sections of the same document.
const staticFiles = {
  'index.html': html,
  'preview.html': '<!doctype html><html lang="ko"><meta charset="utf-8"><meta name="robots" content="noindex"><meta name="viewport" content="width=device-width,initial-scale=1"><title>초안 미리보기</title><link rel="stylesheet" href="/site.css"><script defer src="/preview.js"></script><body><div id="homepage-root"></div></body></html>',
  '404.html': `<!doctype html><html lang="ko"><meta charset="utf-8"><meta name="robots" content="noindex"><title>페이지를 찾을 수 없습니다 | ${brand}</title><a href="/">강의 안내로 돌아가기</a></html>`,
  'robots.txt': `User-agent: *
Allow: /
Sitemap: ${site}sitemap.xml
`,
  'sitemap.xml': `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url><loc>${site}</loc></url>
</urlset>
`,
  '_headers': `/*
  Content-Security-Policy: default-src 'self'; connect-src ${origin} ${askStatusUrl}; img-src 'self' data: blob:; frame-src https://www.youtube-nocookie.com; object-src 'none'; base-uri 'none'
  Referrer-Policy: no-referrer
  X-Content-Type-Options: nosniff
  Cache-Control: no-cache
/
  Content-Security-Policy: frame-ancestors 'none'
/index.html
  Content-Security-Policy: frame-ancestors 'none'
/sample-*
  Content-Security-Policy: frame-ancestors 'none'
/preview
  Content-Security-Policy: frame-ancestors ${app}; connect-src 'none'
  X-Robots-Tag: noindex
`,
}

/** @returns {Record<string, string | Buffer>} */
export function buildTeacherPages(key) {
  if (!/^sb_publishable_[a-zA-Z0-9_-]+$/.test(key)) throw Error('Expected a public Supabase key')
  const bundle = entry => buildSync({
    entryPoints: ['src/components/homepage/studio/' + entry + '.tsx'], bundle: true, minify: true, jsx: 'automatic',
    platform: 'browser', target: 'es2022', write: false, metafile: true,
    define: {
      'process.env.NODE_ENV': '"production"',
      'process.env.HOMEPAGE_ASK_STATUS_URL': JSON.stringify(askStatusUrl),
      'process.env.HOMEPAGE_REST_URL': JSON.stringify(origin + '/rest/v1'),
      'process.env.HOMEPAGE_PUBLISHABLE_KEY': JSON.stringify(key),
    },
  })
  const result = bundle('public')
  const preview = bundle('preview')
  // Detect accidental dependencies on the Next app, demo content and staff-side APIs before publishing.
  for (const name of Object.keys({...result.metafile.inputs, ...preview.metafile.inputs})) {
    if (name.startsWith('src/') && !name.startsWith('src/components/homepage/')) {
      throw Error('Unexpected Pages dependency: ' + name)
    }
  }
  const js = result.outputFiles[0].text
  if (!js.includes(key) || !js.includes(askStatusUrl) ||
      /save_homepage|sb_secret_|SUPABASE_SERVICE_ROLE_KEY|signInWithPassword|homepage_editor|homepage_ask_session|homepage_course_post|\/teacher\/(?:manage|samples|schedule\.csv)/.test(js + preview.outputFiles[0].text)) {
    throw Error('Unexpected public bundle. Check the Pages entry point and environment.')
  }
  /** @type {Record<string, string | Buffer>} */
  const files = { ...staticFiles, 'site.js': js, 'preview.js': preview.outputFiles[0].text }
  for (const [name, source] of Object.entries(assets)) {
    const data = readFileSync(source)
    if (!data.length) throw Error('Empty Pages asset: ' + name)
    files[name] = data
  }
  return files
}

// Temporary prelaunch release. This is the exact static tree shared with the
// instructor. Restore the live feed by removing the overlay at the CLI below.
const reviewCommit = '046374e19ef7cabf2377f17c4d2b60ac98dd6fe1'
function reviewFiles() {
  const git = (...args) => execFileSync('git', args, { maxBuffer: 8 * 1024 * 1024 })
  // GitHub Actions checks out only the main commit. Never resolve a moving tag.
  if (spawnSync('git', ['cat-file', '-e', reviewCommit]).status !== 0) {
    git('fetch', '--no-tags', '--depth=1', 'https://github.com/cow0715/edunote.git', reviewCommit)
  }
  const tree = reviewCommit + ':teacher-feedback'
  const names = git('ls-tree', '--full-tree', '-r', '--name-only', tree).toString().trim().split('\n')
  return Object.fromEntries(names.map(name => [name, git('cat-file', 'blob', tree + '/' + name)]))
}

const courseDescription = '전국연합학력평가 고3 출제위원 출신 추지혜의 수능 영어. 마포·목동·성북 수능 정규반, 시즌1 추세전환부터 시즌4 필승지혜까지 1년 커리큘럼.'
const shareDescription = '마포·목동·성북 고3 수능 영어 정규반 · 연간 커리큘럼과 학원별 시간표'

export function prelaunchFiles(live, review) {
  const files = { ...review }
  for (const name of ['index.html', 'teacher.html']) {
    files[name] = review[name].toString()
      .replaceAll('https://feedback-2027.chujihye.pages.dev/', site)
      .replace(/<title>[^<]*<\/title>/, '<title>추지혜 영어 | 출제자의 시선</title>')
      .replace(/<meta (?:name="description"|property="og:description")[^>]*>/g, '')
      .replace('</head>', '<meta name="description" content="' + courseDescription + '">' +
        '<meta property="og:description" content="' + shareDescription + '"></head>')
  }
  if (!files['site.js']?.length || /supabase|sb_secret_|homepage_editor|indexedDB|localhost|\/api\//i.test(files['site.js'].toString())) {
    throw Error('Expected the standalone instructor preview')
  }
  // Keep the cross-origin draft renderer separate, including its own CSS.
  for (const name of ['preview.js', 'site.css', 'sitemap.xml', ...Object.keys(assets)]) {
    if (!name.startsWith('sample-')) files[name === 'site.css' ? 'preview.css' : name] = live[name]
  }
  files['preview.html'] = live['preview.html'].toString().replace('/site.css', '/preview.css')
  files['_headers'] = live._headers.toString()
    .replace('Cache-Control: no-cache', 'Cache-Control: no-store\n  X-Robots-Tag: noindex, nofollow, noarchive')
    .replace('default-src \'self\';', "default-src 'self'; style-src 'self' 'unsafe-inline';")
    .replace(/connect-src [^;]+;/, "connect-src 'none';")
    .replace('/sample-*', '/teacher*')
  return files
}

// Never deploy extra files left in the output folder by an earlier build.
function writeTeacherPages(files) {
  mkdirSync(dir, { recursive: true })
  for (const entry of readdirSync(dir, { withFileTypes: true, recursive: true })) {
    if (entry.isDirectory()) continue
    const path = relative(dir, resolve(entry.parentPath, entry.name)).split(sep).join('/')
    if (!entry.isFile() || !Object.hasOwn(files, path)) throw Error('Unexpected Pages output: ' + path)
  }
  for (const [name, body] of Object.entries(files)) {
    if (!/^[a-zA-Z0-9_.-]+(?:\/[a-zA-Z0-9_.-]+)*$/.test(name) || name.split('/').some(part => part.startsWith('.'))) throw Error('Invalid asset path')
    mkdirSync(dirname(dir + '/' + name), { recursive: true })
    writeFileSync(dir + '/' + name, body)
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const check = process.argv[2] === '--check'
  const live = buildTeacherPages(check ? 'sb_publishable_local_fixture' : process.env.HOMEPAGE_PUBLISHABLE_KEY)
  const files = check ? live : prelaunchFiles(live, reviewFiles())
  if (!check) writeTeacherPages(files)
  console.log(check ? 'Pages offline check passed in memory.' : 'Pages build complete.', Object.keys(files).length, 'files')
}
