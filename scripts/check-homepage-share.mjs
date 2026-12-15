// Read the two working trees, including uncommitted files, without touching either index.
import { isDeepStrictEqual } from 'node:util'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const home = fileURLToPath(new URL('../', import.meta.url))
const share = resolve(process.argv[2] || join(home, '../../dec26-share/edunote'))
const read = (root, file) => readFileSync(join(root, file), 'utf8').replaceAll('\r\n', '\n')
const sql = 'supabase/migrations/'
const list = (root, folder) => readdirSync(join(root, folder), { recursive: true, withFileTypes: true })
  .filter(f => f.isFile() && /\.(?:tsx?|css)$/.test(f.name))
  .map(f => relative(root,join(f.parentPath, f.name)).replaceAll('\\', '/'))

if (!existsSync(join(share, 'src/app/api/auth/course/ask-oauth.ts'))) {
  throw Error('Share 작업본 위치를 확인하세요. node scripts/check-homepage-share.mjs [Share 경로]')
}

const homepageTests = [
  'homepage-questions.test.ts','homepage-proxy.test.ts','homepage-site.test.tsx',
  'homepage-board.test.tsx','homepage-course-board.test.ts','homepage-audience-picker.test.tsx','homepage-post-sql.test.ts',
  'homepage-ask-ui.test.tsx','homepage-lifecycle-sql.test.ts','homepage-moderation.test.ts',
]
const copies = [
  ...['src/app/ask','src/app/api/homepage'].flatMap(folder =>
    Array.from(new Set([...list(home,folder), ...list(share,folder)]))),
  ...homepageTests.map(name=>'tests/unit/'+name),
  ...readdirSync(join(home,sql)).filter(n=>n.includes('_homepage_') && n.endsWith('.sql')).map(n=>sql+n),
]
console.log('홈페이지 원본과 Share 사본 비교')
for (const file of copies) {
  if (!existsSync(join(home,file))) console.log('Share에만 존재',file)
  else if (!existsSync(join(share,file))) console.log('홈페이지 신규',file)
  else if (read(home,file)!==read(share,file)) console.log('변경됨 · 홈페이지 원본 우선',file)
}

// Version prefixes, not the descriptions, identify migrations. Check both sets
// together before constructing the SQL fixtures, including unstaged SQL.
function checkMigrations() {
  const versions = new Map()
  for (const root of [home,share]) {
    for (const name of readdirSync(join(root,sql))) {
      const match = /^(\d{14})_.*\.sql$/.exec(name)
      // This integration covers December changes. Earlier production migrations are out of scope.
      if (!match || match[1] < '20261201000000') continue
      const previous = versions.get(match[1])
      if (previous && previous !== name) throw Error('12월 SQL 버전 중복 — '+previous+' / '+name)
      if (previous && read(home,sql+name).trimEnd() !== read(share,sql+name).trimEnd()) {
        throw Error('같은 버전의 SQL 내용이 다릅니다. '+name)
      }
      versions.set(match[1],name)
    }
  }
  const chain = [...versions.values()].filter(file =>
    /_(?:homepage_.*|ask_oauth_state|kakao_account_unlink)\.sql$/.test(file)).sort()
  const suffixes = chain.map(name=>name.slice(15,-4))
  if (!isDeepStrictEqual(suffixes.slice(0,7), [
    'homepage_editor','homepage_image_storage','homepage_history','homepage_community',
    'homepage_ask_session','ask_oauth_state','homepage_question_lifecycle',
  ]) || !suffixes.includes('kakao_account_unlink') || !suffixes.includes('homepage_post_audience')) {
    throw Error('홈페이지·Share 마이그레이션 순서를 확인하세요. '+chain.join(', '))
  }
  console.log('12월 SQL 버전 중복 없음 · 통합 검증 순서',chain)
  return chain
}

// Both branches add a scheduled job. Refuse to drop or silently replace any
// existing job, config key or schedule. Only the temporary tree gets a union.
function combinedVercel() {
  const maintenance = '/api/homepage/maintenance'
  const unlink = '/api/cron/kakao-unlink'
  const jobs = new Map()
  function config(root, own, schedule) {
    const { crons, ...settings } = JSON.parse(read(root,'vercel.json'))
    const seen = new Set()
    for (const job of crons) {
      if (seen.has(job.path) || (jobs.has(job.path) && !isDeepStrictEqual(jobs.get(job.path),job))) {
        throw Error('중복되거나 설정이 다른 예약 작업 — '+job.path)
      }
      jobs.set(job.path,job)
      seen.add(job.path)
    }
    if (!seen.has(own) || jobs.get(own).schedule !== schedule) throw Error('예약 작업 누락 또는 시간 변경 — '+own)
    return {settings, common:[...seen].filter(path=>path!==maintenance && path!==unlink).sort()}
  }
  const a = config(home,maintenance,'30 18 * * *')
  const b = config(share,unlink,'45 18 * * *')
  if (!isDeepStrictEqual(a,b)) throw Error('vercel.json 공통 설정 또는 다른 예약 작업에 차이가 있습니다.')
  console.log('예약 작업 병합 검증', [...jobs.keys()])
  return { ...a.settings, crons:[...jobs.values()] }
}

// Keep the Share OAuth/course exceptions and the current homepage method/path checks.
function combinedProxy() {
  const homeProxy = read(home, 'src/proxy.ts')
  const shareProxy = read(share, 'src/proxy.ts')
  const split = "if (pathname === '/api/webhooks/sentry-alert'"
  const auth = "if (request.method === 'GET' && (pathname === '/api/auth/course/login'"
  const i = homeProxy.indexOf(split)
  const j = shareProxy.indexOf(auth)
  if (i < 0 || j < 0 || !shareProxy.slice(j).includes(split)) {
    throw Error('프록시 구조가 변경되었습니다. 두 작업본의 공개 경로와 OAuth 분기를 다시 대조하세요.')
  }
  if (homeProxy.slice(i)!==shareProxy.slice(shareProxy.indexOf(split))) {
    throw Error('공통 프록시 코드에도 차이가 있습니다. 임의로 덮어쓰지 않고 중단합니다.')
  }
  // Fail on any new or changed executable Share prefix instead of losing it.
  const lines = part => part.split('\n').map(line=>line.trim()).filter(line=>line && !line.startsWith('//'))
  const retained = lines(homeProxy.slice(0,i))
  let next = 0
  for (const line of lines(shareProxy.slice(0,j))) {
    const index = retained.indexOf(line,next)
    if (index<0) throw Error('Share 프록시 앞부분에 통합되지 않은 코드가 있습니다. '+line)
    next=index+1
  }
  return homeProxy.slice(0,i) + shareProxy.slice(j)
}

const chain = checkMigrations()
const vercel = combinedVercel()
const proxy = combinedProxy()
const tmp = join(home,'tmp')
mkdirSync(tmp,{ recursive:true })
const scratch = mkdtempSync(join(tmp,'ask-rehearsal-'))
function put(name,content) {
  const file=join(scratch,name)
  mkdirSync(dirname(file), { recursive:true })
  writeFileSync(file,content)
}

// Vitest --root controls discovery but not process.cwd(). Redirect fixture reads
// to the disposable tree, leaving the two worktrees and all SQL files unchanged.
function substitute(source,marker,replacement) {
  if (!source.includes(marker)) throw Error('테스트 준비 코드가 변경되었습니다. '+marker)
  return source.replace(marker,()=>replacement)
}
function sqlTest(root,name) {
  return substitute(read(root,'tests/unit/'+name),"'supabase/migrations/'",JSON.stringify(join(scratch,sql)))
}

try {
  put('src/proxy.ts',proxy)
  put('vercel.json',JSON.stringify(vercel))
  for (const file of [
    'src/app/api/auth/course/[step]/route.ts', 'src/app/api/auth/course/ask-oauth.ts',
    'src/app/api/cron/kakao-unlink/route.ts','src/app/api/webhooks/kakao-unlink/route.ts',
    'supabase/functions/kakao-unlink-dev/handler.ts','supabase/functions/kakao-unlink-dev/worker.ts',
    ...['board','[token]/board'].flatMap(folder=>['/route.ts','/[id]/[asset]/route.ts']
      .map(tail=>'src/app/api/share/'+folder+tail)),
    'src/app/course/sw.js/route.ts','public/course/student.webmanifest',
    'src/app/course/questions/page.tsx', 'src/components/course/homepage-links.tsx', 'src/components/course/action-form.tsx',
    ...['api','utils','share-access','course-access','course-kakao-phone','notice-links','notice-center','parent-access','kakao-unlink',
      'talk-presets','talk-destinations','parent-session','supabase/server','supabase/service'].map(m=>'src/lib/'+m+'.ts'),
    'tests/unit/course-kakao-oauth.test.ts','tests/unit/course-ask-links.test.tsx','tests/unit/notice-links.test.ts',
    'tests/unit/kakao-unlink.test.ts','tests/unit/kakao-unlink-routes.test.ts','tests/unit/kakao-unlink-edge.test.ts',
    'tests/unit/share-board-routes.test.ts','tests/unit/course-board-ui.test.tsx','src/components/course/course-board.tsx',
    'src/components/course/board-preferences.ts','src/components/course/resource-library.tsx',
    sql+'20261210085900_course_identity.sql',
  ]) put(file,read(share,file))

  const swTest='tests/unit/course-sw.test.ts'
  const manifest='public/course/student.webmanifest'
  put(swTest,substitute(read(share,swTest),"'"+manifest+"'",JSON.stringify(join(scratch,manifest))))
  // The dev-copy exception has a dedicated policy fixture. Never mix it into the deployment chain.
  const devPolicy = sql+'20261215090000_dev_public_board_assets.sql'
  put(devPolicy,read(home,devPolicy))
  for (const name of chain) put(sql+name,read(name.includes('_homepage_') ? home : share,sql+name))
  put('tests/unit/ask-oauth-state-sql.test.ts',sqlTest(share,'ask-oauth-state-sql.test.ts'))

  // The isolated unlink fixture already provides the course identity tables.
  // Add the teacher/class columns used by audience checks, then apply the actual
  // migration files in version order before exercising unlink, retries and replay.
  const unlinkTest = 'kakao-unlink-sql.test.ts'
  const original = sqlTest(share,unlinkTest)
  const loop = original.match(/    for \(const file of \[\s*'\d+_homepage_editor\.sql',[^\]]+\]\) await db\.exec\(migration\(file\)\)/)?.[0]
  if (!loop || !loop.includes('kakao_account_unlink.sql')) throw Error('Share 연결 해제 SQL 준비 단계를 확인하세요.')
  for (const [file] of loop.matchAll(/\d{14}_\w+\.sql/g)) {
    if (!chain.includes(file)) throw Error('통합 검증에서 누락된 마이그레이션 — '+file)
  }
  put('tests/unit/'+unlinkTest,substitute(original,loop,`
    await db.exec(\`
      alter table public.teacher add column id uuid unique;
      alter table public.class add column teacher_id uuid, add column archived_at timestamptz;
      alter table storage.objects enable row level security;
    \`)
    for (const file of ${JSON.stringify(chain)}) await db.exec(migration(file))
  `))

  const selectHelper = 'tests/unit/homepage-select-helper.ts'
  put(selectHelper, read(home, selectHelper))
  for (const name of homepageTests) {
    let source=name.endsWith('-sql.test.ts') ? sqlTest(home,name) : read(home,'tests/unit/'+name)
    if (name==='homepage-lifecycle-sql.test.ts') {
      const mark='    await db.exec(migration(lifecycle))'
      source=substitute(source,mark,"    await db.exec(migration('20261214190000_ask_oauth_state.sql'))\n"+mark)
    }
    put('tests/unit/'+name,source)
  }
  // Reuse Share's mocked Kakao responses to exercise the actual cross-worktree cookie handoff.
  const login = 'tests/unit/ask-oauth.test.ts'
  put(login,read(share,login)+`
import { GET as questions } from '@/app/api/homepage/questions/route'
import { POST as logout } from '@/app/api/homepage/logout/route'

it('can still log out with the cookie issued by OAuth after a full sign-in pause',async()=>{
  const state = await begin('write')
  success()
  expect((await finish(state)).headers.get('location')).toBe(origin+'/ask?view=write')
  const token = ctx.jar.get('edunote_ask')
  const cookie = 'edunote_ask='+token+'; edunote_course='+existing.edunote_course
  const record = ctx.issue.mock.calls[0][0]
  expect(record.token_hash).toBe(createHash('sha256').update(token!).digest('hex'))
  vi.stubEnv('HOMEPAGE_ASK_ENABLED','false')
  const disabled = await questions(new NextRequest(origin+'/api/homepage/questions',{headers:{cookie}}))
  const {login,logoutNonce,rows} = await disabled.json()
  expect(login).toBe(false)
  expect(rows).toBeUndefined()
  expect(logoutNonce).toBeTruthy()
  const revoke = vi.fn().mockResolvedValue({error:null})
  ctx.from.mockImplementation((table:string)=>{
    expect(table).toBe('homepage_ask_session')
    return {
      select:()=>({eq:()=>({gt:()=>({maybeSingle:async()=>({data:record,error:null})})})}),
      delete:()=>({eq:revoke}),
    }
  })
  const response = await logout(new NextRequest(origin+'/api/homepage/logout',{
    method:'POST',headers:{cookie,origin,'x-homepage':'ask','x-ask-nonce':logoutNonce},
  }))
  expect(response.status).toBe(204)
  expect(revoke).toHaveBeenCalledWith('token_hash',record.token_hash)
  expect(response.cookies.getAll().map(c=>c.name)).toEqual(['edunote_ask'])
  expect(Object.fromEntries(ctx.jar)).toMatchObject(existing)
})
`)
  // Use the homepage sources directly, including its latest session helper. Resolve React and Next once.
  const alias = {}
  for (const dir of ['app/api/auth/course','app/api/cron/kakao-unlink','app/api/webhooks/kakao-unlink',
    'app/api/share','app/course/questions','app/course/sw.js','components/course','lib','proxy']) {
    alias['@/'+dir] = join(scratch,'src',dir).replaceAll('\\','/')
  }
  alias['@'] = join(home,'src').replaceAll('\\','/')
  put('vitest.config.mjs','export default '+JSON.stringify({
    envFile:false,resolve:{alias},test:{include:['tests/unit/*.test.{ts,tsx}'],setupFiles:['./offline.mjs'],maxWorkers:2},
  }))
  put('offline.mjs',"globalThis.fetch = async () => { throw Error('실제 네트워크 요청 금지') }")
  const env = { NODE_ENV:'test', NO_COLOR:'1' }
  for (const name of ['SystemRoot','TEMP','TMP','PATH']) if (process.env[name]) env[name]=process.env[name]
  execFileSync(process.execPath,[join(home,'node_modules/vitest/vitest.mjs'),'run','--root',scratch],{
    env, stdio:'inherit',
  })
} finally {
  // mkdtemp allocated a fresh subdirectory inside the homepage worktree.
  if (dirname(scratch)===tmp) rmSync(scratch,{recursive:true,force:true})
}
