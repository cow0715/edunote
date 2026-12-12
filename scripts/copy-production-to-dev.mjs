import { createClient } from '@supabase/supabase-js'
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve, join } from 'node:path'
import { parseEnv } from 'node:util'
import { pathToFileURL } from 'node:url'

const qi = (value) => `"${value.replaceAll('"', '""')}"`
const tableName = (table) => `${qi(table.schema)}.${qi(table.name)}`
const hash = (data) => createHash('sha256').update(data).digest('hex')
class CopyError extends Error {}
const fail = (message) => { throw new CopyError(message) }

export function projectRef(value) {
  const url = new URL(value)
  if (url.protocol !== 'https:' || !/^[a-z0-9]+\.supabase\.co$/.test(url.hostname) || url.pathname !== '/' || url.search || url.hash || url.username || url.password) {
    fail('기본 https://<project-ref>.supabase.co URL만 허용합니다.')
  }
  return url.hostname.split('.')[0]
}

export function dbEnvironment(value, ref, readonly) {
  const url = new URL(value)
  const user = decodeURIComponent(url.username)
  const direct = url.hostname === `db.${ref}.supabase.co` && user === 'postgres'
  const pooler = /^[a-z0-9.-]+\.pooler\.supabase\.com$/.test(url.hostname) && user === `postgres.${ref}` && (url.port || '5432') === '5432'
  if (!['postgres:', 'postgresql:'].includes(url.protocol) || (!direct && !pooler) || url.pathname !== '/postgres' || url.search || url.hash) {
    fail('DB URL의 프로젝트가 일치하지 않습니다. direct 또는 5432 Session pooler URL을 사용하세요(쿼리 옵션 금지).')
  }
  return {
    ...process.env,
    PGHOST: url.hostname, PGPORT: url.port || '5432', PGUSER: user,
    PGPASSWORD: decodeURIComponent(url.password), PGDATABASE: 'postgres',
    PGSSLMODE: 'require', PGCONNECT_TIMEOUT: '20',
    // 운영 DB에 보내는 모든 SQL과 pg_dump 세션을 읽기 전용으로 강제한다.
    PGOPTIONS: readonly ? '-c default_transaction_read_only=on -c statement_timeout=300000' : '',
    // libpq의 PGHOSTADDR/서비스 설정이 검증한 호스트를 우회하지 못하게 한다.
    PGHOSTADDR: '', PGSERVICE: '', PGSERVICEFILE: '',
  }
}

export function configuration(env, local) {
  const required = (key) => env[key]?.trim() || fail(`${key} 설정이 필요합니다.`)
  const sourceUrl = required('COPY_PROD_URL')
  const targetUrl = local.NEXT_PUBLIC_SUPABASE_URL || fail('.env.local 개발 URL이 필요합니다.')
  const sourceRef = projectRef(sourceUrl)
  const targetRef = projectRef(targetUrl)
  if (sourceRef === targetRef) fail('운영과 개발 프로젝트가 같습니다. 복사를 차단합니다.')
  if (required('COPY_DEV_PROJECT_REF') !== targetRef) fail('COPY_DEV_PROJECT_REF가 .env.local과 다릅니다.')
  return {
    sourceUrl: new URL(sourceUrl).origin, targetUrl: new URL(targetUrl).origin, sourceRef, targetRef,
    sourceKey: required('COPY_PROD_SERVICE_ROLE_KEY'),
    targetKey: local.SUPABASE_SERVICE_ROLE_KEY || fail('.env.local 개발 service role key가 필요합니다.'),
    sourceDb: dbEnvironment(required('COPY_PROD_DB_URL'), sourceRef, true),
    targetDb: dbEnvironment(required('COPY_DEV_DB_URL'), targetRef, false),
  }
}

function pg(command, args, env, input) {
  const result = spawnSync(command, args, { env, input, encoding: 'utf8', maxBuffer: 1024 * 1024 * 1024, windowsHide: true })
  // PostgreSQL 오류에는 실제 행/개인정보가 들어갈 수 있으므로 원문을 출력하지 않는다.
  if (result.error || result.status !== 0) fail(`${command} 실패(exit ${result.status ?? '실행 불가'}). PATH/클라이언트 버전/접속 권한/스키마를 확인하세요. 민감한 DB 오류 출력은 생략했습니다.`)
  return result.stdout
}
const sql = (env, query) => pg('psql', ['-X', '-q', '-A', '-t', '-v', 'ON_ERROR_STOP=1'], env, query)
const json = (env, query) => JSON.parse(sql(env, query).trim() || '[]')
const inventoryQuery = `select coalesce(json_agg(t order by t.schema,t.name),'[]') from (
  select n.nspname as schema,c.relname as name,
    (select json_agg(json_build_object('name',a.attname,'type',format_type(a.atttypid,a.atttypmod)) order by a.attnum)
     from pg_attribute a where a.attrelid=c.oid and a.attnum>0 and not a.attisdropped) as columns
  from pg_class c join pg_namespace n on n.oid=c.relnamespace
  where c.relkind in ('r','p') and not c.relispartition
    and (n.nspname='public' or (n.nspname='auth' and c.relname in ('users','identities')))
) t;`

export function checkSchema(source, target) {
  for (const table of source) {
    const other = target.find((t) => t.schema === table.schema && t.name === table.name)
    if (!other || table.columns.some((c) => !other.columns.some((d) => d.name === c.name && d.type === c.type))) {
      fail(`개발 스키마가 호환되지 않습니다: ${tableName(table)}. 먼저 migration을 적용하세요.`)
    }
  }
}

export function checkDevelopmentAccess(access) {
  if (access.anonTables !== 0 || access.anonFunctions !== 0) {
    fail('개발 DB의 익명 테이블/RPC 접근이 열려 있습니다. 실제 데이터 복사 전에 개발 전용 권한 정리를 적용하세요.')
  }
}

async function checked(promise, label) {
  const { data, error } = await promise
  if (error) fail(`${label} 실패. Storage 권한/용량/네트워크를 확인하세요.`)
  return data
}

export async function listFiles(client, bucket, prefix = '') {
  const files = []
  for (let offset = 0; ; offset += 1000) {
    const page = await checked(client.storage.from(bucket).list(prefix, { limit: 1000, offset, sortBy: { column: 'name', order: 'asc' } }), '파일 목록')
    for (const item of page) {
      const name = prefix ? `${prefix}/${item.name}` : item.name
      if (item.id == null) files.push(...await listFiles(client, bucket, name))
      else files.push({ name, metadata: item.metadata })
    }
    if (page.length < 1000) return files
  }
}

const bucketOptions = (b) => ({ public: b.public, fileSizeLimit: b.file_size_limit, allowedMimeTypes: b.allowed_mime_types })
async function inventory(client) {
  const buckets = await checked(client.storage.listBuckets(), '버킷 목록')
  const result = []
  for (const bucket of buckets) result.push({ bucket, files: await listFiles(client, bucket.id) })
  return result
}

async function bytes(client, bucket, name) {
  const blob = await checked(client.storage.from(bucket).download(name), '파일 다운로드')
  return Buffer.from(await blob.arrayBuffer())
}

// 전체 개발 DB(public + auth)를 복구할 수 있는 데이터 백업. 스키마는 변경하지 않는다.
function backupDatabase(env, directory) {
  const tables = json(env, `select coalesce(json_agg(t),'[]') from (
    select schemaname as schema,tablename as name from pg_tables where schemaname in ('public','auth')
  ) t;`)
  const file = join(directory, 'dev-data.sql')
  pg('pg_dump', ['--data-only', '--column-inserts', '--no-owner', '--no-privileges', '--schema=public', '--schema=auth', '--file', file], env)
  const truncate = tables.length ? `TRUNCATE ${tables.map(tableName).join(', ')} RESTART IDENTITY;` : ''
  writeFileSync(join(directory, 'restore-dev.sql'), `BEGIN;\nSET LOCAL session_replication_role=replica;\n${truncate}\n\\ir dev-data.sql\nCOMMIT;\n`, { mode: 0o600 })
}

// replica 모드에서 생략된 외래키를 COMMIT 전에 실데이터에 대해 검증한다.
const validateForeignKeys = `DO $validate$
DECLARE r record; bad boolean;
BEGIN
 FOR r IN
  SELECT c.conname, c.conrelid::regclass AS child, c.confrelid::regclass AS parent,
   string_agg(format('x.%I IS NOT NULL', a.attname),' AND ' ORDER BY k.ord) AS nonnull,
   string_agg(format('x.%I = y.%I', a.attname, b.attname),' AND ' ORDER BY k.ord) AS comparison
  FROM pg_constraint c
  JOIN pg_namespace n ON n.oid=c.connamespace
  CROSS JOIN LATERAL unnest(c.conkey,c.confkey) WITH ORDINALITY k(a,b,ord)
  JOIN pg_attribute a ON a.attrelid=c.conrelid AND a.attnum=k.a
  JOIN pg_attribute b ON b.attrelid=c.confrelid AND b.attnum=k.b
  WHERE c.contype='f' AND n.nspname IN ('public','auth')
  GROUP BY c.oid,c.conname,c.conrelid,c.confrelid
 LOOP
  EXECUTE format('SELECT EXISTS(SELECT 1 FROM %s x WHERE %s AND NOT EXISTS(SELECT 1 FROM %s y WHERE %s))',r.child,r.nonnull,r.parent,r.comparison) INTO bad;
  IF bad THEN RAISE EXCEPTION 'Foreign key validation failed'; END IF;
 END LOOP;
END $validate$;`

export async function main(args = process.argv.slice(2)) {
  if (args.includes('--help')) {
    console.log('미리보기: node scripts/copy-production-to-dev.mjs\n실행: node scripts/copy-production-to-dev.mjs --apply --confirm=<개발 project ref>\n설정/복구: docs/COPY_PRODUCTION_TO_DEV.md')
    return
  }
  if (args.some((arg) => arg !== '--apply' && !arg.startsWith('--confirm='))) fail('알 수 없는 실행 옵션입니다.')
  const env = parseEnv(readFileSync('.env.copy-production.local', 'utf8'))
  const local = parseEnv(readFileSync('.env.local', 'utf8'))
  const config = configuration(env, local)
  const apply = args.includes('--apply')
  if (apply && !args.includes(`--confirm=${config.targetRef}`)) fail('--confirm=<개발 project ref>가 필요합니다.')
  const clientOptions = { auth: { persistSession: false, autoRefreshToken: false } }
  // 이 클라이언트는 list/download에만 사용한다. 운영에는 upload/update/remove를 호출하지 않는다.
  const source = createClient(config.sourceUrl, config.sourceKey, clientOptions)
  const target = createClient(config.targetUrl, config.targetKey, clientOptions)
  pg('pg_dump', ['--version'], config.sourceDb)
  const sourceTables = json(config.sourceDb, inventoryQuery)
  const targetTables = json(config.targetDb, inventoryQuery)
  for (const database of [config.sourceDb, config.targetDb]) {
    if (sql(database, "select count(*) from pg_partitioned_table p join pg_class c on c.oid=p.partrelid join pg_namespace n on n.oid=c.relnamespace where n.nspname='public';").trim() !== '0') {
      fail('파티션 테이블은 이 스크립트에서 지원하지 않습니다.')
    }
  }
  checkSchema(sourceTables, targetTables)
  const access = json(config.targetDb, `SELECT json_build_object(
    'anonTables',(SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
      WHERE n.nspname='public' AND c.relkind IN ('r','p','v','m')
      AND (has_table_privilege('anon',c.oid,'SELECT') OR has_table_privilege('anon',c.oid,'INSERT')
        OR has_table_privilege('anon',c.oid,'UPDATE') OR has_table_privilege('anon',c.oid,'DELETE'))),
    'anonFunctions',(SELECT count(*) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
      WHERE n.nspname='public' AND p.prokind='f' AND has_function_privilege('anon',p.oid,'EXECUTE')
      AND NOT EXISTS(SELECT 1 FROM pg_depend x WHERE x.classid='pg_proc'::regclass AND x.objid=p.oid AND x.deptype='e'))
  );`)
  checkDevelopmentAccess(access)
  const tables = json(config.targetDb, `WITH RECURSIVE affected(oid) AS (
    SELECT c.oid FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
    WHERE c.relkind IN ('r','p') AND NOT c.relispartition
      AND (n.nspname='public' OR (n.nspname='auth' AND c.relname IN ('users','identities')))
    UNION SELECT fk.conrelid FROM pg_constraint fk JOIN affected a ON a.oid=fk.confrelid WHERE fk.contype='f'
  ) SELECT json_agg(json_build_object('schema',n.nspname,'name',c.relname))
    FROM affected a JOIN pg_class c ON c.oid=a.oid JOIN pg_namespace n ON n.oid=c.relnamespace;`)
  if (tables.some((t) => !['public', 'auth'].includes(t.schema))) fail('다른 스키마가 개발 데이터에 연결돼 있습니다. 자동 교체를 중단합니다.')
  const sourceStorage = await inventory(source)
  const targetStorage = await inventory(target)
  for (const { bucket } of sourceStorage) {
    const other = targetStorage.find((b) => b.bucket.id === bucket.id)?.bucket
    if (other && JSON.stringify(bucketOptions(other)) !== JSON.stringify(bucketOptions(bucket))) {
      fail(`버킷 설정이 다릅니다: ${bucket.id}. 개발 설정을 맞춘 뒤 재실행하세요.`)
    }
  }
  const fileCount = (items) => items.reduce((sum, b) => sum + b.files.length, 0)
  console.log(`운영(읽기 전용): ${config.sourceRef}\n개발(쓰기 대상): ${config.targetRef}\nDB: public 전체 + auth.users/identities 교체(개발 로그인 세션 초기화)\nStorage: 운영 ${fileCount(sourceStorage)}개 복사 / 개발 ${fileCount(targetStorage)}개 백업\n개발 전용 파일은 유지, 동일 경로는 덮어쓰기. 스키마/RLS/Storage 정책은 유지.`)
  if (!apply) { console.log('미리보기 완료. 변경하지 않았습니다.'); return }
  if (env.COPY_DEV_SERVICES_STOPPED !== 'yes') fail('개발 앱/워커/cron을 중지하고 COPY_DEV_SERVICES_STOPPED=yes를 설정하세요.')
  if (local.SOLAPI_API_KEY || local.SOLAPI_API_SECRET) fail('실제 문자 발송 방지를 위해 .env.local의 SOLAPI_API_KEY/SECRET을 비우세요.')
  const directory = resolve('.local-data-copies', new Date().toISOString().replaceAll(':', '-'))
  mkdirSync(directory, { recursive: true, mode: 0o700 })
  backupDatabase(config.targetDb, directory)
  // 백업 이름은 해시로 고정하여 원본 파일 경로에 의한 로컬 경로 이탈을 방지한다.
  const storageBackup = []
  for (const { bucket, files } of targetStorage) {
    for (const file of files) {
      const data = await bytes(target, bucket.id, file.name)
      const backup = `${hash(`${bucket.id}/${file.name}`)}.bin`
      writeFileSync(join(directory, backup), data, { mode: 0o600 })
      storageBackup.push({ bucket: bucket.id, name: file.name, backup, sha256: hash(data), metadata: file.metadata })
    }
  }
  writeFileSync(join(directory, 'storage-backup.json'), JSON.stringify({ projectRef: config.targetRef, buckets: targetStorage.map((b) => b.bucket), files: storageBackup }, null, 2), { mode: 0o600 })
  console.log(`개발 백업 완료: ${directory}`)
  const dumpPath = join(directory, 'production-data.sql')
  const sequences = json(config.sourceDb, `select coalesce(json_agg(json_build_object('schema',schemaname,'name',sequencename)),'[]') from pg_sequences where schemaname='public';`)
  // pg_dump에서 --schema와 --table을 함께 쓰면 --table이 우선하므로 public 테이블도 명시한다.
  pg('pg_dump', ['--data-only', '--column-inserts', '--no-owner', '--no-privileges', ...[...sourceTables, ...sequences].map((t) => `--table=${tableName(t)}`), '--file', dumpPath], config.sourceDb)
  const dump = readFileSync(dumpPath, 'utf8').replaceAll(config.sourceUrl, config.targetUrl)
  writeFileSync(dumpPath, dump, { mode: 0o600 })
  let copied = 0
  for (const { bucket, files } of sourceStorage) {
    const exists = targetStorage.some((b) => b.bucket.id === bucket.id)
    if (exists) {
      const other = targetStorage.find((b) => b.bucket.id === bucket.id).bucket
      if (JSON.stringify(bucketOptions(other)) !== JSON.stringify(bucketOptions(bucket))) fail(`버킷 설정이 다릅니다: ${bucket.id}. 개발 설정을 맞춘 뒤 재실행하세요.`)
    } else await checked(target.storage.createBucket(bucket.id, bucketOptions(bucket)), '개발 버킷 생성')
    for (const file of files) {
      const data = await bytes(source, bucket.id, file.name)
      await checked(target.storage.from(bucket.id).upload(file.name, data, {
        upsert: true, contentType: file.metadata?.mimetype || 'application/octet-stream',
        cacheControl: String(file.metadata?.cacheControl || '3600'),
      }), '개발 파일 업로드')
      if (hash(await bytes(target, bucket.id, file.name)) !== hash(data)) fail('개발 파일 해시 검증 실패')
      copied++
      if (copied % 25 === 0) console.log(`Storage ${copied}/${fileCount(sourceStorage)} 검증 완료`)
    }
  }
  // CASCADE 대신 모든 영향 테이블을 먼저 확인한다. 외부 스키마 참조는 TRUNCATE 오류로 안전하게 중단한다.
  const countChecks = sourceTables.map((t) => `IF (SELECT count(*) FROM ${tableName(t)}) <> ${sql(config.sourceDb, `SELECT count(*) FROM ${tableName(t)};`).trim()} THEN RAISE EXCEPTION 'Row count mismatch'; END IF;`).join('\n')
  const restore = join(directory, 'apply-production.sql')
  writeFileSync(restore, `BEGIN;\nSET LOCAL session_replication_role=replica;\nTRUNCATE ${tables.map(tableName).join(', ')} RESTART IDENTITY;\n\\ir production-data.sql\n${validateForeignKeys}\nDO $counts$ BEGIN\n${countChecks}\nEND $counts$;\nCOMMIT;\n`, { mode: 0o600 })
  pg('psql', ['-X', '-q', '-v', 'ON_ERROR_STOP=1', '--file', restore], config.targetDb)
  console.log(`완료: DB 트랜잭션/행 수/외래키 및 Storage ${copied}개 SHA-256 검증. 백업: ${directory}`)
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main().catch((error) => {
    // URL, 키, SQL, 개인정보가 예외 메시지에 섞여 나가지 않도록 상세 출력은 제한한다.
    if (error instanceof CopyError) console.error(error.message)
    console.error('복사 중단. 설정/접속/스키마/용량과 docs/COPY_PRODUCTION_TO_DEV.md를 확인하세요. DB 적용은 트랜잭션이며 Storage는 부분 복사됐을 수 있습니다. .local-data-copies 백업을 보존하세요.')
    process.exitCode = 1
  })
}
