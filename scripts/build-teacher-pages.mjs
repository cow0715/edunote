import { createHash } from 'node:crypto'
import { execFileSync, spawnSync } from 'node:child_process'
import { buildSync } from 'esbuild'
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const dir = 'tmp/teacher-pages/dist'
const site = 'https://chujihye.com/'
const origin = 'https://rjaawwrcgegfjtiztsou.supabase.co'
const app = 'https://admin.chujihye.com'
const askStatusUrl = site + 'teacher/ask-status'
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

const privacySections = [
  ['운영자와 적용 범위', '<p>추에이펙스(대표 추지혜, 사업자등록번호 <span class="keep-together">749-16-02797</span>)는 추지혜영어 공식 홈페이지와 수강생·보호자를 위한 에듀노트(EduNote) 학습관리 서비스를 직접 운영하는 개인정보처리자입니다. 추에이펙스가 개인정보의 처리 목적과 방법을 정하고, 개인정보 관련 문의와 권리 행사 요청을 받습니다. 이 방침은 홈페이지 질문 게시판, 학생용 내 수업, 학부모 리포트에 적용됩니다.</p>'],
  ['학생·학부모 회원가입', '<p><strong>수집 목적</strong> 학생·학부모의 온라인 학습관리 서비스 회원가입 및 수강생·보호자 자격 확인</p><p><strong>수집 항목 및 조건</strong> 카카오계정 식별값(필수), 카카오계정 전화번호(필수)</p><p>강사 또는 조교가 수업 명부에 학생·보호자 연락처를 미리 등록합니다. 명부 등록만으로 온라인 회원가입이 완료되지는 않습니다. 학생과 보호자는 전화번호를 직접 입력하지 않습니다. 회원가입 시 카카오 동의를 통해 제공받은 전화번호가 해당 역할의 명부 번호와 일치하면 계정을 연결하여 가입을 완료합니다. 번호를 제공하지 않거나 일치하지 않으면 가입할 수 없으며 담당 강사에게 문의할 수 있습니다.</p><p>카카오계정 전화번호는 학생·학부모 회원가입을 위한 명부 대조와 계정 연결 확인에만 사용하며 가입 세션 또는 계정 연결 확인 기록에 저장될 수 있습니다. 연결 해제 후 다시 가입할 때도 같은 절차를 거칩니다. 일반 재로그인, 홈페이지 질문, 강사·조교 로그인에서는 카카오계정 전화번호를 요청하지 않습니다. 수업 알림은 명부에 등록된 연락처를 사용합니다.</p>'],
  ['조교 계정 관리', '<p>담당 강사가 조교 계정 발급과 담당 반 접근 권한 관리를 위해 조교 이름, 로그인 이메일 및 담당 반 정보(필수)를 등록합니다. 조교는 이메일과 비밀번호로 로그인합니다.</p>'],
  ['수업 운영과 학습 기록', '<p>수업 운영에 필요한 학생 이름, 소속 수업 및 명부 연락처와, 해당하는 경우 보호자 연락처 및 학생과의 연결 정보를 처리합니다. 출결, 숙제, 시험 답안과 성적, 오답 및 학습 기록을 관리하여 수업을 운영하고 학생과 연결된 보호자에게 학습 현황을 제공합니다.</p>'],
  ['홈페이지 질문과 답변', '<p>질문 작성자를 구분하기 위해 카카오 계정에서 변환한 식별값을 사용합니다. 질문 로그인 쿠키는 최대 24시간 유지됩니다. 답변을 위해 질문 분류, 제목, 내용, 선택한 사진, 답변과 공개 동의 기록을 처리합니다.</p><p>질문은 기본 비공개입니다. 등록한 질문과 이후에 작성된 답변은 로그인한 작성자가 내 질문에서 확인할 수 있습니다. 운영자는 질문을 확인하고 답변하기 위해 질문 내용과 첨부 사진을 열람할 수 있습니다.</p><p>공개에 동의한 질문도 운영자가 답변을 작성하고 공개를 승인한 뒤에만 공개 Q&amp;A에 게시합니다. 공개 범위는 제목, 질문 내용과 답변입니다. 첨부 사진은 공개하지 않습니다. 내 질문에서 공개 동의를 철회하거나 질문 삭제를 요청할 수 있습니다.</p>'],
  ['가입 안내와 수업 알림톡', '<p>최초 가입 링크를 학생·보호자 명부에 등록된 연락처로 알림톡을 통해 안내하는 기능은 도입 예정입니다. 가입 안내용 알림톡 템플릿 승인과 발송 설정이 완료된 뒤 적용할 예정입니다.</p><p>학생 숙제·단어 재시험·모의고사 재시험 알림톡은 발송 시점에 수업 명부에 등록된 학생 연락처를 사용합니다. 명부 번호가 없거나 유효하지 않으면 해당 알림톡을 발송하지 않습니다. 발송 시 수신 전화번호, 안내 내용과 발송 결과를 처리합니다. 이 발송 기준은 개발환경에서 검증했으며 운영 적용 예정입니다. 에듀노트의 발송 이력과 발송업체가 보관하는 기록은 보유기간이 다릅니다.</p>'],
  ['보유기간과 파기', '<p>질문 삭제 요청이 접수되거나 열람 기한이 지나면 해당 기록의 열람을 중단합니다. 열람 기한은 질문·답변의 경우 등록 후 1년, 사진의 경우 최초 답변 후 30일과 등록 후 90일 중 먼저 도래하는 날까지입니다. 매일 한국 시간 오전 3시대에 파기 작업을 예약해 두었습니다. 한 번에 최대 10건씩 처리하며, 첨부 사진이 있으면 저장소에서 사진을 먼저 삭제한 뒤 질문과 답변을 삭제합니다. 사진의 열람 기한만 지난 경우에는 사진만 삭제합니다. 처리가 끝나지 않은 항목은 이후 작업에서 다시 처리합니다.</p><p>카카오 앱 연결 해제가 확인되면 계정 연결·세션·추가 확인 기록을 정리하고, 명부·학습 기록·발송 이력은 별도로 관리하도록 구현했습니다. 계정 연결 해제 처리는 운영 적용 전입니다.</p><p>수강 명부·연락처·학습 기록은 최종 수강 종료 후 최대 30일, 문자·알림톡 및 수동으로 기록한 발송 내역은 발송 후 최대 90일까지 보유합니다. 추지혜 대표가 매일 파기 대상을 직접 확인합니다. 보유기간이 끝나기 전이라도 처리 목적이 달성되어 더 이상 필요하지 않은 정보는 지체 없이 파기합니다. 이 기준은 아직 적용 전입니다. 문자와 수동 발송 기록은 알림톡과 구분해 보유기간을 검토하고 있습니다. 보유 근거가 사라진 전자기록은 복구하기 어려운 방식으로 파기하고, 법령상 보존 의무가 있는 기록은 해당 기간 동안 분리하여 보관합니다.</p>'],
  ['개인정보 처리위탁', '<p>추에이펙스는 다음 업무에 외부 서비스를 이용합니다.</p><p>Cloudflare, Inc.는 홈페이지 접속 요청을 처리하며 이 과정에서 IP 주소와 요청 경로 등을 처리할 수 있습니다. Vercel Inc.는 로그인과 질문·학습관리 요청을 처리합니다. Vercel의 서버 함수 실행 지역은 서울로 설정했습니다. Supabase Pte. Ltd.는 데이터베이스, 인증 및 파일 저장소를 제공합니다.</p><p>문자와 알림톡 발송은 솔라피 주식회사(SOLAPI)에 맡깁니다. SOLAPI는 국내 발송 정보(전화번호, 발송 시각·결과, 메시지 내용)를 국내에서 처리하고 발송일로부터 1년간 보관한다고 안내합니다. 에듀노트 내부의 발송 기록은 발송 후 최대 90일까지 보유합니다. <a href="https://solapi.com/notices/20261102-104008">SOLAPI 발송 정보 보관 안내</a></p><p>시험지 사진에서 이름과 답안을 읽고 채점하는 과정에서 네이버클라우드의 CLOVA OCR과 Anthropic의 Claude API를 사용했습니다. 당시에는 사진에 적힌 학생 이름과 답안도 처리 대상에 포함될 수 있었습니다. 현재는 이 방식으로 시험지 사진을 처리하지 않습니다. <a href="https://guide.ncloud-docs.com/docs/clovaocr-troubleshoot-common">CLOVA OCR 안내</a>에 따르면 원본과 인식 결과는 저장하지 않고 요금 확인용 로그만 남깁니다.</p>'],
  ['개인정보 국외 보관·이전', '<p>홈페이지에 접속하면 브라우저가 HTTPS로 Cloudflare, Inc.(privacyquestions@cloudflare.com)에 접속 IP 주소와 요청 경로 등을 전송합니다. 사이트 제공과 보안을 위한 접속 기록은 미국·유럽에서 처리될 수 있습니다. Cloudflare의 개인정보 처리 부속계약에 따르면 해당 개인정보는 서비스 계약이 만료·종료되는 때와 계약상 의무를 이행하기 위한 처리가 더 이상 필요하지 않은 때 중 먼저 도래하는 시점까지 보유합니다. <a href="https://www.cloudflare.com/cloudflare-customer-dpa/">Cloudflare 개인정보 처리 부속계약</a> <a href="https://www.cloudflare.com/trust-hub/south-korea-pipa/">Cloudflare 한국 이용자 안내</a></p><p>로그인이나 질문 등록, 학습 서비스 이용 시 브라우저가 인증 정보와 입력 내용을 HTTPS로 Vercel Inc.(privacy@vercel.com)에 전송합니다. 서버 함수는 서울에서 실행되며 서비스 운영과 보안에 필요한 정보는 미국 등에서도 처리될 수 있습니다. <a href="https://vercel.com/legal/dpa">Vercel 처리 조건</a></p><p>운영 Supabase 프로젝트의 데이터베이스·인증·파일 저장소는 싱가포르 리전 <span class="keep-together">(ap-southeast-1)</span>에 있습니다. 공개 게시판과 자료를 조회할 때에도 이용자의 브라우저에서 저장소로 접속 요청이 전달될 수 있습니다. 계정 연결 정보, 학습 기록, 질문·답변 및 첨부 사진은 해당 기능 이용 시 HTTPS로 전송하며, 위 보유기간과 파기 기준을 적용합니다. Supabase 개인정보 문의처는 <a href="mailto:privacy@supabase.com">privacy@supabase.com</a>입니다.</p><p>현재 Supabase 무료 플랜에는 프로젝트 자동 백업이 포함되지 않습니다. 데이터베이스 저장 위치와 기술지원·모니터링에 관여하는 업체의 소재지는 다를 수 있습니다. <a href="https://supabase.com/legal/subprocessors">Supabase 재위탁 업체 목록</a></p><p>과거 시험지 인식에 사용한 Claude API는 기본 설정에서 미국과 유럽·아시아·호주 지역으로 요청을 보낼 수 있습니다. Anthropic은 별도 계약, 법적 의무, 이용정책 위반 등의 예외를 제외하고 입력과 출력을 30일 이내에 삭제한다고 안내합니다. <a href="https://privacy.claude.com/en/articles/7996890-where-are-your-servers-located-do-you-host-your-models-on-eu-servers">처리 지역 안내</a> · <a href="https://privacy.claude.com/en/articles/7996866-how-long-do-you-store-my-organization-s-data">보관기간 안내</a></p><p>국외 이전에 관한 문의나 거부 요청은 아래 개인정보 보호책임자에게 할 수 있습니다. 싱가포르 저장소 이용이 필요한 질문 등록이나 온라인 학습 기록 조회는 이전을 거부하면 이용이 제한될 수 있습니다.</p>'],
  ['권리 행사와 문의', '<p>이용자와 법정대리인은 개인정보 열람, 정정·삭제, 처리정지 또는 동의 철회를 요청할 수 있습니다. 질문 게시판의 공개 동의 철회와 삭제는 내 질문에서도 요청할 수 있습니다. 문의 시 비밀번호나 인증번호는 보내지 마세요.</p><p>개인정보 보호책임자는 추에이펙스 대표 추지혜입니다. 개인정보 관련 문의와 권리 행사 요청은 <a href="tel:01025246501">010-2524-6501</a>로 접수합니다.</p>'],
  ['미성년자', '<p>만 14세 미만 아동의 개인정보 처리에 동의가 필요한 경우 법정대리인의 동의를 받고 동의 여부를 확인합니다. 홈페이지 질문은 만 14세 미만인 경우 보호자가 본인 계정으로 문의해 주세요. 질문과 사진에는 자녀의 이름이나 연락처 등 개인정보를 적지 마세요.</p>'],
  ['시행일', '<p>시행 예정일은 2026년 12월 26일입니다. 변경 시 홈페이지 공지사항에 변경 내용과 적용일을 안내합니다.</p>'],
]

export function studentDestination(value) {
  try {
    const url = new URL(value)
    return url.origin === 'https://student.chujihye.com' &&
      url.pathname === '/' && !url.username && !url.password && !url.search && !url.hash
      ? url.origin : ''
  } catch {
    return ''
  }
}

const privacyCss = `
@font-face{font-family:JHE;src:url(/homepage-view/PretendardVariable.woff2);font-display:swap}
body.policy{margin:0;background:#fff;color:#16212e;font:16px/1.75 JHE,system-ui,sans-serif;word-break:keep-all;overflow-wrap:anywhere}
.policy main{width:min(704px,calc(100% - 36px));margin:auto;padding:28px 0 56px}
.policy h1{font-size:clamp(30px,6vw,48px);line-height:1.2;margin:24px 0 16px;letter-spacing:-.04em}
.policy h2{font-size:21px;line-height:1.4;margin:0 0 10px}
.policy section{border-top:1px solid #dfd5c9;padding:24px 0}
.policy p{margin:0 0 10px}
.policy .keep-together{white-space:nowrap}
.policy a,.policy-links a{color:inherit;text-underline-offset:4px}
.policy-links{font:14px/1.5 JHE,system-ui,sans-serif;background:#0f1a2b;color:#fff;padding:6px max(5%,calc((100% - 1120px)/2)) 22px;display:flex;flex-wrap:wrap;gap:8px 24px}
.policy-links a{display:inline-flex;align-items:center;min-height:44px}
`

function privacyPage() {
  return `<!doctype html>
<html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow"><title>개인정보 처리방침 | 추지혜영어</title>
<link rel="stylesheet" href="/privacy.css"></head>
<body class="policy"><main><header><a href="/">추지혜영어 홈</a><h1>개인정보 처리방침</h1>
</header>
${privacySections.map(([title, content]) => `<section><h2>${title}</h2>${content}</section>`).join('\n')}
</main></body></html>`
}


export function prelaunchFiles(live, review, { studentUrl = '' } = {}) {
  const destination = studentDestination(studentUrl)
  const links = '<nav class="policy-links" aria-label="홈페이지 하단 링크"><a href="/privacy">개인정보 처리방침</a>' +
    (destination ? '<a href="' + destination + '">내 수업</a>' : '') + '</nav>'
  const files = { ...review, 'privacy.html': privacyPage(), 'privacy.css': privacyCss }
  for (const name of ['index.html', 'teacher.html']) {
    files[name] = review[name].toString()
      .replaceAll('https://feedback-2027.chujihye.pages.dev/', site)
      .replace(/<title>[^<]*<\/title>/, '<title>추지혜 영어 | 출제자의 시선</title>')
      .replace(/<meta (?:name="description"|property="og:description")[^>]*>/g, '')
      .replace('</head>', '<meta name="description" content="' + courseDescription + '">' +
        '<meta property="og:description" content="' + shareDescription + '"><link rel="stylesheet" href="/privacy.css"></head>')
      .replace('</body>', links + '</body>')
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

const launchPages = {
  '/': ['추지혜 영어 | 출제자의 시선', '마포·목동·성북 고3 수능 영어 정규반. 시즌1 추세전환 개강일과 주간 시간표, 학원별 수강 문의.'],
  '/greeting': ['인사말 · 약력 | 추지혜 영어', '수능 영어를 가르치는 추지혜 선생님의 인사말과 약력.'],
  '/method': ['f(x) 독해 | 추지혜 영어', '글쓴이와 출제자의 의도를 읽는 수능 영어 독해법과 예시 문항.'],
  '/curriculum': ['커리큘럼 | 추지혜 영어', '추세전환·기출지혜·추격삼점·필승지혜로 이어지는 고3 수능 영어 연간 커리큘럼.'],
  '/books': ['콘텐츠 | 추지혜 영어', '시즌별 본교재와 해설서, 하프·풀 모의고사, 어휘·문장 교재와 낭중지추 과제.'],
  '/learning-care': ['학습 관리 | 추지혜 영어', '수능 영어 주간 학습 루틴, 오답노트와 단어장.'],
  '/reviews': ['수강 후기 | 추지혜 영어', '추지혜 수능 영어 수강생이 전하는 수업 후기.'],
  '/academies': ['출강 학원 | 추지혜 영어', '마포·목동·성북 고3 수능 정규반의 주간 시간표와 개강일.'],
  '/consult': ['수강 문의 | 추지혜 영어', '미래탐구 마포·목동과 학림학원 성북 주소 및 수강 등록 연락처.'],
}

export function launchFiles(live, review, options) {
  const files = prelaunchFiles(live, review, options)
  const source = 'src/components/homepage/revision/'
  const bundle = (entry, config) => buildSync({
    entryPoints: [source + entry + '.tsx'], bundle: true, minify: true,
    jsx: 'automatic', write: false, ...config,
  }).outputFiles[0].text
  const server = { exports: {} }
  const serverSource = bundle('server', { platform: 'node', format: 'cjs', packages: 'external', minify: false })
  new Function('require', 'module', 'exports', serverSource)(createRequire(import.meta.url), server, server.exports)
  const { renderSeason } = server.exports
  files['site.js'] = bundle('browser', {
    platform: 'browser', target: 'es2022',
    define: {
      'process.env.HOMEPAGE_ASK_STATUS_URL': JSON.stringify(askStatusUrl),
      'process.env.HOMEPAGE_REST_URL': JSON.stringify(origin + '/rest/v1'),
      'process.env.HOMEPAGE_PUBLISHABLE_KEY': JSON.stringify(options?.publicKey ?? 'sb_publishable_local_fixture'),
      'process.env.HOMEPAGE_STUDENT_URL': JSON.stringify(studentDestination(options?.studentUrl)),
    },
  })
  files['site.css'] = [
    readFileSync('node_modules/tailwindcss/preflight.css', 'utf8').replace(/var\(--spacing[^)]*\)/g, '0'),
    ...['season.css', 'revision-editorial.css'].map(name => readFileSync(source + name, 'utf8')),
  ].join('\n')
  // The licensed original can be supplied at build time without redistributing it in Git.
  if (options?.greetingFontPath) {
    const fontName = 'KyoboHandwriting2020pdy.woff2'
    files['revision/' + fontName] = readFileSync(options.greetingFontPath)
    files['site.css'] = files['site.css'].replace(
      'NanumPenScript-Regular.ttf") format("truetype")',
      fontName + '") format("woff2")',
    )
  }
  const webAssets = 'public/homepage-view/revision'
  for (const name of readdirSync(webAssets)) {
    if (['favicon.svg','favicon-16.png','favicon-32.png','favicon-48.png','favicon-96.png','apple-touch-icon-180.png','icon-512.png'].includes(name)) {
      files[name] = readFileSync(webAssets + '/' + name)
      continue
    }
    if (!/^[a-zA-Z0-9_.-]+[.](jpg|png|ttf)$/.test(name) && name !== 'OFL.txt') throw Error('Unexpected homepage image or font: ' + name)
    files['revision/' + name] = readFileSync(webAssets + '/' + name)
  }
  files['homepage-view/PretendardVariable.woff2'] = live['PretendardVariable.woff2']
  const shell = files['index.html'].toString()
    .replace('<body>', '<body class="teacher-site">')
    .replace(/<link rel="preload" as="image"[^>]*>/g, '')
  const website = JSON.stringify({
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    name: brand,
    alternateName: ['추지혜영어', '추지혜 영어 | 출제자의 시선'],
    url: site,
    sameAs: ['https://www.youtube.com/@chuapex_eng', 'https://www.instagram.com/chuapex_eng'],
  })
  const page = (path, name, copy, indexable) => {
    const canonical = new URL(path, site).href
    const preload = options?.greetingFontPath
      ? '<link rel="preload" href="/revision/KyoboHandwriting2020pdy.woff2" as="font" type="font/woff2" crossorigin>'
      : ''
    const verification = path === '/'
      ? '<meta name="google-site-verification" content="QdVdd8tOC1Rm7BXTdJzxN9WW4wsCx_KiM1sQ4YIiLY4">' +
        '<meta name="naver-site-verification" content="e3db5a33472f4acca05cf7469d34bbe199e9c1b1">'
      : ''
    return shell
      .replace(/<meta name="robots"[^>]*>/, indexable ? '' : '<meta name="robots" content="noindex">')
      .replace(/<title>[^<]*<\/title>/, '<title>' + name + '</title>')
      .replace(/<meta name="description"[^>]*>/, '<meta name="description" content="' + copy + '">')
      .replace(/<meta property="og:title"[^>]*>/, '<meta property="og:title" content="' + name + '">')
      .replace('</head>', '<link rel="canonical" href="' + canonical + '"><meta property="og:url" content="' + canonical + '">' + verification + preload + (path === "/" ? '<script type="application/ld+json">' + website + '</script>' : '') + '</head>')
      .replace('<div id="root"></div>', '<div id="root">' + renderSeason(path) + '</div>')
  }
  for (const [path, [name, copy]] of Object.entries(launchPages)) {
    files[path === '/' ? 'index.html' : path.slice(1) + '.html'] = page(path, name, copy, true)
  }
  for (const [slug, label] of [['notices','공지사항'],['replay','복습 영상'],['resources','자료실'],['qna','Q&A']]) {
    files[slug+'.html'] = page('/'+slug, label+' | 추지혜 영어', launchPages['/'][1], false)
  }
  files['teacher.html'] = page('/teacher', '수강생 전용 | 추지혜 영어', launchPages['/'][1], false)
  files['robots.txt'] = live['robots.txt']
  files['sitemap.xml'] = '<?xml version="1.0" encoding="UTF-8"?>\n' +
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
    Object.keys(launchPages).map(path => '  <url><loc>' + new URL(path, site).href + '</loc></url>').join('\n') +
    '\n</urlset>\n'
  files['_headers'] = files['_headers'].toString().replace("connect-src 'none';", 'connect-src ' + origin + ' ' + askStatusUrl + ';').replace('  X-Robots-Tag: noindex, nofollow, noarchive\n', '')
    + '/privacy\n  X-Robots-Tag: noindex\n/teacher*\n  X-Robots-Tag: noindex\n'
  files['404.html'] = live['404.html']
  const version = createHash('sha256').update(files['site.js']).digest('hex').slice(0,12)
  const styleVersion = createHash('sha256').update(files['site.css']).digest('hex').slice(0,12)
  const brandHead = `
<meta property="og:site_name" content="${brand}">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="icon" href="/favicon-48.png" sizes="48x48" type="image/png">
<link rel="icon" href="/favicon-96.png" sizes="96x96" type="image/png">
<link rel="icon" href="/icon-512.png" sizes="512x512" type="image/png">
<link rel="icon" href="/favicon-32.png" sizes="32x32">
<link rel="icon" href="/favicon-16.png" sizes="16x16">
<link rel="apple-touch-icon" href="/apple-touch-icon-180.png">
<meta name="theme-color" content="#0F1A2B">
<link rel="preload" href="/homepage-view/PretendardVariable.woff2" as="font" type="font/woff2" crossorigin>`
  for (const file of Object.keys(files).filter(name => name.endsWith('.html'))) {
    files[file] = files[file].toString()
      .replace(/<link rel="icon"[^>]*>|<meta name="theme-color"[^>]*>/g, '')
      .replace(/<meta property="og:site_name"[^>]*>/g, '')
      .replace('href="/site.css"', 'href="/site.css?v=' + styleVersion + '"')
      .replace('src="/site.js"', 'src="/site.js?v=' + version + '"')
      .replace('</head>', brandHead + '</head>')
  }
  files['_headers'] = files['_headers'].replace('  Cache-Control: no-store\n', '')
  files['_headers'] += '/homepage-view/Pretendard-*.woff2\n  Cache-Control: public, max-age=31536000, immutable\n/revision/KyoboHandwriting2020pdy.woff2\n  Cache-Control: public, max-age=31536000, immutable\n'
  files['homepage-view/kakao-login.png'] = readFileSync('public/homepage-view/kakao-login.png')
  files['_worker.js'] = readFileSync('scripts/homepage-ask-worker.mjs')
  files['_routes.json'] = JSON.stringify({version:1,include:['/ask','/ask/*','/api/auth/ask/*','/api/homepage/questions*','/api/homepage/logout','/teacher/ask-status','/_next/static/*'],exclude:[]})
  delete files['teacher/season/icon.png']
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
  const files = check ? live : launchFiles(live, reviewFiles(), {
    publicKey: process.env.HOMEPAGE_PUBLISHABLE_KEY,
    studentUrl: process.env.HOMEPAGE_STUDENT_URL,
    greetingFontPath: process.env.HOMEPAGE_GREETING_FONT_PATH,
  })
  if (!check) writeTeacherPages(files)
  console.log(check ? 'Pages offline check passed in memory.' : 'Pages build complete.', Object.keys(files).length, 'files')
}
