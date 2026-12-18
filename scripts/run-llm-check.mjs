import { build } from 'esbuild'
import { loadEnvFile } from 'node:process'
import { existsSync } from 'node:fs'

if (existsSync('.env.local')) loadEnvFile('.env.local')
// Never persist synthetic usage in the application DB.
process.env.COST_TRACKING_ENABLED = 'false'
await build({
  entryPoints: ['scripts/llm-check.ts'], outfile: 'build/llm-check.cjs',
  bundle: true, packages: 'external', platform: 'node', target: 'node24', format: 'cjs',
})
const { runLlmCheck } = await import('../build/llm-check.cjs').then(module => module.default)
try {
  await runLlmCheck(process.argv.slice(2))
} catch {
  console.error('검증 실패. 명령 인수, OpenAI 설정 및 응답 결과를 확인하세요. 자동 재시도하지 않습니다.')
  process.exitCode = 1
}
