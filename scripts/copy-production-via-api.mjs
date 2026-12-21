// Phase 1 only: back up development, stage public rows and copy Storage.
// Applying the staged rows is an explicit administrator transaction, documented separately.
import { createClient } from '@supabase/supabase-js'
import { createHash } from 'node:crypto'
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { parseEnv } from 'node:util'
import { pathToFileURL } from 'node:url'
import { listFiles, projectRef } from './copy-production-to-dev.mjs'

const digest = (bytes) => createHash('sha256').update(bytes).digest('hex')
const stageTable = 'edunote_dev_copy_stage'

export function stageBody(meta, raw) {
  // Keep raw JSON numbers intact, including PostgreSQL bigint values above 2^53.
  if (!Array.isArray(JSON.parse(raw))) throw new Error('Expected JSON array')
  return `${JSON.stringify(meta).slice(0, -1)},"payload":${raw}}`
}

export function remapTeacherRows(raw, mapping) {
  return JSON.stringify(JSON.parse(raw).map((row) => {
    const target = mapping.find((item) => item.source === row.auth_id)?.target
    if (!target) throw new Error('Development login mapping is missing')
    return { ...row, auth_id: target }
  }))
}

export function summarizePages(text) {
  let depth = 0, start = -1, quoted = false, escaped = false, rows = 0, batches = 0
  for (let i = 0; i < text.length; i++) {
    const char = text[i]
    if (quoted) {
      if (escaped) escaped = false
      else if (char === '\\') escaped = true
      else if (char === '"') quoted = false
      continue
    }
    if (char === '"') quoted = true
    else if (char === '[' || char === '{') {
      if (depth === 0) { if (char !== '[') throw new Error('Expected page array'); start = i }
      depth++
    } else if (char === ']' || char === '}') {
      depth--
      if (depth < 0) throw new Error('Invalid page boundary')
      if (depth === 0) { rows += JSON.parse(text.slice(start, i + 1)).length; batches++ }
    } else if (depth === 0 && char.trim()) throw new Error('Unexpected page content')
  }
  if (depth || quoted || !batches) throw new Error('Incomplete page backup')
  return { rows, batches }
}

export async function forEachConcurrent(items, action, limit = 4) {
  let next = 0
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) await action(items[next++])
  }))
}

async function request(url, key, resource, options = {}, source = false) {
  if (source && !['GET', 'HEAD'].includes(options.method || 'GET')) throw new Error('Production writes are forbidden')
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const result = await fetch(`${url}/rest/v1/${resource}`, {
        ...options, headers: { apikey: key, Authorization: `Bearer ${key}`, ...options.headers },
        signal: AbortSignal.timeout(120_000),
      })
      if (!result.ok) throw new Error(`REST status ${result.status}`)
      return result
    } catch {
      if (attempt === 2) throw new Error(`REST request failed (${source ? 'source read' : 'development'})`)
    }
  }
}

async function checked(result, label) {
  const { data, error } = await result
  if (error) throw new Error(`${label} failed`)
  return data
}

export async function main(args = process.argv.slice(2)) {
  const run = args.find((arg) => arg.startsWith('--run='))?.slice(6)
  if (!run || !/^[a-f0-9-]{36}$/.test(run) || !args.includes('--confirm=otlyfjciikngdoazjusq')) throw new Error('Explicit development run/confirmation required')
  const config = parseEnv(readFileSync('.env.copy-production.local', 'utf8'))
  const local = parseEnv(readFileSync('.env.local', 'utf8'))
  const sourceUrl = new URL(config.COPY_PROD_URL).origin
  const targetUrl = new URL(local.NEXT_PUBLIC_SUPABASE_URL).origin
  if (projectRef(sourceUrl) !== 'rjaawwrcgegfjtiztsou' || projectRef(targetUrl) !== 'otlyfjciikngdoazjusq') throw new Error('Unexpected project')
  if (local.SOLAPI_API_KEY || local.SOLAPI_API_SECRET) throw new Error('Disable real SMS keys first')
  const tables = JSON.parse(readFileSync('.local-data-copies/api-copy-tables.json', 'utf8'))
  const mapping = JSON.parse(readFileSync('.local-data-copies/api-copy-auth-map.json', 'utf8'))
  const directory = resolve('.local-data-copies', run)
  mkdirSync(directory, { recursive: true, mode: 0o700 })
  if (existsSync(join(directory, 'complete.json'))) throw new Error('Completed run cannot be overwritten')
  const sourceKey = config.COPY_PROD_SERVICE_ROLE_KEY, targetKey = local.SUPABASE_SERVICE_ROLE_KEY
  const anon = await fetch(`${targetUrl}/rest/v1/student?select=id&limit=0`, { headers: { apikey: local.NEXT_PUBLIC_SUPABASE_ANON_KEY } })
  if (anon.ok) throw new Error('Development anonymous read access is open')
  const putStage = (meta, payload) => request(targetUrl, targetKey, stageTable, {
    method: 'POST', headers: { 'Content-Type': 'application/json', Prefer: 'resolution=merge-duplicates,return=minimal' },
    body: stageBody({ run_id: run, ...meta }, payload),
  })
  const summary = []
  const resume = args.includes('--resume')
  const stageRows = async (kind, table, replace = false) => {
      if (!/^[a-z_][a-z0-9_]*$/.test(table.name) || !table.pk?.length) throw new Error('Invalid table manifest')
      if (replace) {
        if (kind !== 'source') throw new Error('Original development backup cannot be replaced')
        await request(targetUrl, targetKey, `${stageTable}?run_id=eq.${run}&kind=eq.source&schema_name=eq.public&table_name=eq.${table.name}`, { method: 'DELETE' })
      }
      const source = kind === 'source', url = source ? sourceUrl : targetUrl, key = source ? sourceKey : targetKey
      const path = join(directory, `${kind}-public-${table.name}.jsonl`)
      writeFileSync(path, '', { mode: 0o600 })
      let offset = 0, total = null, batch = 0
      while (true) {
        const result = await request(url, key, `${table.name}?select=*&order=${table.pk.map((pk) => `${encodeURIComponent(pk)}.asc`).join(',')}`, {
          headers: { Range: `${offset}-${offset + 499}`, Prefer: 'count=exact' },
        }, source)
        const raw = await result.text()
        const length = JSON.parse(raw).length
        const count = Number(result.headers.get('content-range')?.split('/')[1])
        if (!Number.isSafeInteger(count) || (total !== null && total !== count)) throw new Error('Source changed during pagination')
        total = count
        appendFileSync(path, `${raw}\n`)
        let staged = raw
        if (source) {
          staged = staged.replaceAll(sourceUrl, targetUrl)
          if (table.name === 'teacher') staged = remapTeacherRows(staged, mapping)
        }
        await putStage({ kind, schema_name: 'public', table_name: table.name, batch }, staged)
        offset += length; batch++
        if (offset >= total) break
        if (!length) throw new Error('Pagination ended early')
      }
      if (offset !== total) throw new Error('Row count mismatch')
      console.log(`${kind}: ${table.name} ${total} rows staged`)
      return { kind, table: table.name, rows: total, batches: batch, sha256: digest(readFileSync(path)) }
  }
  if (resume) {
    for (const kind of ['backup', 'source']) for (const table of tables) {
      const raw = readFileSync(join(directory, `${kind}-public-${table.name}.jsonl`), 'utf8')
      summary.push({ kind, table: table.name, ...summarizePages(raw), sha256: digest(raw) })
    }
    console.log('Resuming from completed table snapshots; preserving original backups')
  } else {
    for (const kind of ['backup', 'source']) for (const table of tables) summary.push(await stageRows(kind, table))
  }
  const clientOptions = { auth: { persistSession: false, autoRefreshToken: false } }
  const sourceClient = createClient(sourceUrl, sourceKey, clientOptions)
  const targetClient = createClient(targetUrl, targetKey, clientOptions)
  const sourceBuckets = await checked(sourceClient.storage.listBuckets(), 'Source buckets')
  const targetBuckets = await checked(targetClient.storage.listBuckets(), 'Target buckets')
  const download = async (client, bucket, name) => Buffer.from(await (await checked(client.storage.from(bucket).download(name), 'Download')).arrayBuffer())
  const backup = resume ? JSON.parse(readFileSync(join(directory, 'storage-backup.json'), 'utf8')).files : []
  if (resume) {
    for (const file of backup) if (!/^[a-f0-9]{64}\.bin$/.test(file.backup) || digest(readFileSync(join(directory, file.backup))) !== file.sha256) throw new Error('Original Storage backup is damaged')
  } else {
  for (const bucket of targetBuckets) {
    for (const file of await listFiles(targetClient, bucket.id)) {
      const bytes = await download(targetClient, bucket.id, file.name)
      const name = `${digest(`${bucket.id}/${file.name}`)}.bin`
      writeFileSync(join(directory, name), bytes, { mode: 0o600 })
      backup.push({ bucket: bucket.id, name: file.name, backup: name, sha256: digest(bytes), metadata: file.metadata })
    }
  }
  writeFileSync(join(directory, 'storage-backup.json'), JSON.stringify({ projectRef: projectRef(targetUrl), buckets: targetBuckets, files: backup }, null, 2), { mode: 0o600 })
  }
  console.log(`Development Storage backup complete: ${backup.length} files`)
  let copied = 0, byteCount = 0
  for (const bucket of sourceBuckets) {
    const other = targetBuckets.find((item) => item.id === bucket.id)
    const options = { public: bucket.public, fileSizeLimit: bucket.file_size_limit, allowedMimeTypes: bucket.allowed_mime_types }
    if (!other) await checked(targetClient.storage.createBucket(bucket.id, options), 'Create development bucket')
    else if (other.public !== bucket.public || other.file_size_limit !== bucket.file_size_limit || JSON.stringify(other.allowed_mime_types) !== JSON.stringify(bucket.allowed_mime_types)) throw new Error('Bucket settings differ')
    const existingFiles = new Set(other ? (await listFiles(targetClient, bucket.id)).map((file) => file.name) : [])
    await forEachConcurrent(await listFiles(sourceClient, bucket.id), async (file) => {
      const bytes = await download(sourceClient, bucket.id, file.name)
      const matches = existingFiles.has(file.name) && digest(await download(targetClient, bucket.id, file.name)) === digest(bytes)
      if (!matches) {
        await checked(targetClient.storage.from(bucket.id).upload(file.name, bytes, { upsert: true, contentType: file.metadata?.mimetype || 'application/octet-stream', cacheControl: String(file.metadata?.cacheControl || '3600') }), 'Development upload')
        if (digest(await download(targetClient, bucket.id, file.name)) !== digest(bytes)) throw new Error('Storage SHA-256 mismatch')
      }
      copied++; byteCount += bytes.length
      if (copied % 25 === 0) console.log(`Storage verified: ${copied} files`)
    })
  }
  console.log(`Storage verification complete: ${copied} files (${byteCount} bytes)`)
  // A final count check catches inserts/deletes while the source was being read.
  const readCount = async (entry) => {
    const result = await request(sourceUrl, sourceKey, `${entry.table}?select=${tables.find((table) => table.name === entry.table).pk[0]}`, { method: 'HEAD', headers: { Prefer: 'count=exact' } }, true)
    return Number(result.headers.get('content-range')?.split('/')[1])
  }
  const changed = new Set()
  await forEachConcurrent(summary.filter((item) => item.kind === 'source'), async (entry) => {
    if (await readCount(entry) !== entry.rows) changed.add(entry.table)
  })
  // Refresh the associated parent state when new questions/checkpoints were added.
  if (changed.has('exam_question') || changed.has('exam_question_tag')) changed.add('week')
  if (changed.has('pdf_import_checkpoint')) changed.add('pdf_import_job')
  for (const name of changed) {
    console.log(`Refreshing changed source table: ${name}`)
    const index = summary.findIndex((entry) => entry.kind === 'source' && entry.table === name)
    summary[index] = await stageRows('source', tables.find((table) => table.name === name), true)
  }
  await forEachConcurrent(summary.filter((item) => item.kind === 'source'), async (entry) => {
    if (await readCount(entry) !== entry.rows) throw new Error('Production row count changed again; do not finalize')
  })
  const complete = { run, summary, files: copied, bytes: byteCount, authMode: 'preserve-development-login', completedAt: new Date().toISOString() }
  writeFileSync(join(directory, 'complete.json'), JSON.stringify(complete, null, 2), { mode: 0o600 })
  await putStage({ kind: 'ready', schema_name: 'meta', table_name: 'manifest', batch: 0 }, JSON.stringify([complete]))
  console.log(`READY ${run}: ${summary.filter((item) => item.kind === 'source').reduce((sum, item) => sum + item.rows, 0)} rows, ${copied} files (${byteCount} bytes). Administrator transaction still required.`)
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main().catch(() => { console.error('Copy preparation stopped. Existing development DB rows are unchanged. Preserve .local-data-copies backups; Storage may be partially copied. Credentials and row contents are not printed.'); process.exitCode = 1 })
}
