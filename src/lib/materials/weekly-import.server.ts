import 'server-only'
import { ZIP_LIMIT } from '../weekly-mock'
import { parseWeeklyMock, ImportError } from '../weekly-mock-zip'

export const weeklyBucket = 'weekly-mock-ex2'
export const weeklyPath = (teacher: string, key: string) => teacher + '/' + key + '.zip'

export function inspectWeeklyZip(bytes: Uint8Array) {
  if (bytes.length > ZIP_LIMIT) throw new ImportError('32MB 이하 파일만 지원합니다.')
  const archive = parseWeeklyMock(bytes)
  const { sha256, contentHash, preview, release } = archive
  return {
    archive,
    identity: {
      sha: sha256,
      content: contentHash,
      fingerprint: preview.fingerprint,
      external: preview.externalId,
      contract: release?.contract_version ?? null,
    },
  }
}
