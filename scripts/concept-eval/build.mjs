import { build } from 'esbuild'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const output = resolve(root, 'tmp/concept-decision-20261019/bin')
mkdirSync(output, { recursive: true })
const ignore = resolve(output, '.gitignore')
if (!existsSync(ignore)) writeFileSync(ignore, '*\n', { flag: 'wx' })
const sourceFiles = {
  protocol: 'scripts/concept-eval/protocol.ts', providers: 'scripts/concept-eval/providers.ts',
  anchors: 'src/lib/question-concept-anchors.ts', concepts: 'src/lib/question-concepts.ts',
  runner: 'scripts/concept-eval/run.ts', helpers: 'scripts/concept-eval/runner-helpers.ts',
  dataset: 'src/lib/question-concept-eval-dataset.ts',
}
const hashes = Object.fromEntries(Object.entries(sourceFiles).map(([name, path]) => [
  name, createHash('sha256').update(readFileSync(resolve(root, path), 'utf8')).digest('hex'),
]))
await build({
  absWorkingDir: root,
  entryPoints: ['scripts/concept-eval/prepare.ts', 'scripts/concept-eval/run.ts', 'scripts/concept-eval/protocol.ts'],
  outdir: output, outExtension: { '.js': '.cjs' },
  bundle: true, packages: 'external', platform: 'node', target: 'node22', format: 'cjs', logLevel: 'warning',
  define: { __CONCEPT_EVAL_BUILD_HASHES__: JSON.stringify(hashes) },
})
console.log(JSON.stringify({ built: ['prepare.cjs', 'run.cjs', 'protocol.cjs'], output }))
