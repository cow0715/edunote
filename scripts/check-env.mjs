// Offline inventory. Never print variable values or require production credentials in CI.
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

const automatic = new Set([
  'NODE_ENV', 'NEXT_RUNTIME', 'VERCEL_ENV', 'VERCEL_DEPLOYMENT_ID', 'VERCEL_GIT_COMMIT_SHA',
  'CLOUD_RUN_EXECUTION', 'CLOUD_RUN_JOB', 'CLOUD_RUN_TASK_ATTEMPT',
])

function issue(message) {
  console.error(message)
  process.exitCode = 1
}

function inventory(file, template = false) {
  const keys = new Set()
  const lines = readFileSync(file, 'utf8').split(/\r?\n/)
  for (const [index, line] of lines.entries()) {
    const declaration = template ? line.replace(/^\s*#\s*/, '') : line
    const key = declaration.match(/^\s*(?:export\s+)?([A-Z][A-Z0-9_]*)\s*=/)?.[1]
    if (!key) continue
    if (keys.has(key)) issue(`${file}:${index + 1} 중복 변수 ${key}`)
    keys.add(key)
  }
  return keys
}

const documented = inventory('.env.example', true)
const files = readdirSync('src', { recursive: true, withFileTypes: true })
  .filter(entry => entry.isFile() && /\.[cm]?[jt]sx?$/.test(entry.name))
  .map(entry => join(entry.parentPath, entry.name))
files.push('scripts/pdf-worker.ts', 'scripts/build-teacher-pages.mjs')
const used = new Set()
for (const file of files) {
  const source = readFileSync(file, 'utf8')
  for (const [, key] of source.matchAll(/\bprocess\.env\.([A-Z][A-Z0-9_]*)\b/g)) {
    if (!automatic.has(key)) used.add(key)
  }
}
for (const key of used) {
  if (!documented.has(key)) issue(`.env.example 누락 ${key}`)
}
for (const file of process.argv.slice(2)) {
  const keys = inventory(file)
  for (const key of keys) {
    if (!automatic.has(key) && !documented.has(key)) issue(`${file} 미문서화 변수 ${key}`)
  }
}
console.log(`직접 참조 ${used.size}개, 예시 파일 등록 ${documented.size}개`)
