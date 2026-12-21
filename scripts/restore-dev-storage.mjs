import { createClient } from '@supabase/supabase-js'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { resolve, join, basename } from 'node:path'
import { parseEnv } from 'node:util'
import { projectRef } from './copy-production-to-dev.mjs'

async function main() {
  const [directory, confirmation] = process.argv.slice(2)
  if (!directory || !confirmation) throw new Error()
  const root = resolve(directory)
  const local = parseEnv(readFileSync('.env.local', 'utf8'))
  const ref = projectRef(local.NEXT_PUBLIC_SUPABASE_URL)
  const manifest = JSON.parse(readFileSync(join(root, 'storage-backup.json'), 'utf8'))
  if (manifest.projectRef !== ref || confirmation !== `--confirm=${ref}`) throw new Error()
  const target = createClient(local.NEXT_PUBLIC_SUPABASE_URL, local.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } })
  // 변경 전에 모든 백업 파일을 검증한다.
  for (const file of manifest.files) {
    if (basename(file.backup) !== file.backup || !/^[a-f0-9]{64}\.bin$/.test(file.backup)) throw new Error()
    const data = readFileSync(join(root, file.backup))
    if (createHash('sha256').update(data).digest('hex') !== file.sha256) throw new Error()
  }
  for (const file of manifest.files) {
    const { error } = await target.storage.from(file.bucket).upload(file.name, readFileSync(join(root, file.backup)), {
      upsert: true, contentType: file.metadata?.mimetype || 'application/octet-stream',
      cacheControl: String(file.metadata?.cacheControl || '3600'),
    })
    if (error) throw new Error()
  }
  console.log(`개발 Storage 기존 파일 ${manifest.files.length}개 복구 완료. 복사로 새로 생긴 파일/버킷은 유지됩니다.`)
}

main().catch(() => {
  console.error('복구 실패. 사용법: node scripts/restore-dev-storage.mjs .local-data-copies/<백업 폴더> --confirm=<개발 ref>. 개발 연결/백업 무결성/Storage 권한을 확인하세요.')
  process.exitCode = 1
})
