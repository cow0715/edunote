/**
 * 단어 뜻 채점 — 공급자별 모델 비교
 *
 * 다의어·유사어·품사·오타·-ing/-ed 등 경계 사례를 모은 답안 세트를 두 모델에 같은 규칙으로 넣고
 * (1) 사람이 정한 기대값 대비 정확도, (2) 두 모델 간 불일치, (3) 시간을 비교한다.
 *
 * ⚠️ 실제 LLM 호출 = 과금. 사용자 요청 시만.
 *   npx tsx scripts/compare-vocab-grading-models.ts
 *   npx tsx scripts/compare-vocab-grading-models.ts --runs 3     # 각 모델 3회 반복 (일관성 확인)
 */

import { CASES } from './vocab-grading-cases'
import fs from 'fs'
import path from 'path'

function loadEnv() {
  const envPath = path.resolve(process.cwd(), '.env.local')
  if (!fs.existsSync(envPath)) return
  for (const line of fs.readFileSync(envPath, 'utf-8').split('\n')) {
    const m = line.match(/^([^#=]+)=(.*)$/)
    if (m) process.env[m[1].trim()] = m[2].trim().replace(/^["']|["']$/g, '')
  }
}
loadEnv()


async function main() {
  const { gradeVocabItemsDetailed } = await import('../src/lib/llm/vocab')
  const { createLlmExecution } = await import('../src/lib/llm/client')
  const { configuredProvider } = await import('../src/lib/llm/tasks')
  const { getModelCatalog, estimateLlmCost, MODEL_IDS, getModel } = await import('../src/lib/llm/models')
  const runsArg = process.argv.indexOf('--runs')
  const runs = runsArg >= 0 ? Number(process.argv[runsArg + 1]) || 1 : 1
  const models = configuredProvider() === 'openai' ? [MODEL_IDS.sol, MODEL_IDS.luna] : [MODEL_IDS.sonnet46, MODEL_IDS.haiku]

  const items = CASES.map((c) => ({ number: c.number, english_word: c.english_word, student_answer: c.student_answer, correct_answer: c.correct_answer }))
  if (models.some((model) => !getModelCatalog().some((candidate) => candidate.id === model))) {
    throw new Error('비교 모델을 중앙 모델 목록에 등록해주세요.')
  }
  console.warn('⚠️ 기존 기대값 중 일부는 현재 채점 규칙과 충돌합니다. 아래 일치율은 잠정 참고값입니다.')
  const results: Record<string, { grades: boolean[][]; ms: number[]; cost: (number | null)[] }> = {}

  for (const model of models) {
    results[model] = { grades: [], ms: [], cost: [] }
    for (let r = 0; r < runs; r++) {
      const t = Date.now()
      const execution = createLlmExecution({ 'vocab.gradeMeaning': model })
      const detailed = await gradeVocabItemsDetailed(items, undefined, { execution })
      const graded = detailed.results
      results[model].cost.push(estimateLlmCost(model, detailed.usage))
      results[model].ms.push(Date.now() - t)
      const byNum = new Map(graded.map((g) => [g.number, g.is_correct]))
      results[model].grades.push(CASES.map((c) => byNum.get(c.number) ?? false))
    }
  }

  // ── 출력 ──
  const short = (m: string) => getModel(m)?.label ?? m
  console.log(`\n${'#'.padStart(3)}  ${'단어'.padEnd(13)} ${'정답'.padEnd(12)} ${'학생답'.padEnd(12)} 기대  ${models.map(short).join('   ')}  비고`)
  console.log('─'.repeat(100))
  const acc: Record<string, number> = {}
  const flip: Record<string, number> = {}
  let disagree = 0
  for (let i = 0; i < CASES.length; i++) {
    const c = CASES[i]
    const cells = models.map((m) => {
      const votes = results[m].grades.map((g) => g[i])
      const yes = votes.filter(Boolean).length
      const majority = yes * 2 > votes.length
      const consistent = yes === 0 || yes === votes.length
      if (!consistent) flip[m] = (flip[m] ?? 0) + 1
      if (majority === c.expected) acc[m] = (acc[m] ?? 0) + 1
      const mark = majority ? '✓' : '✗'
      const badge = majority === c.expected ? ' ' : '❌'
      return `${mark}${badge}${consistent ? ' ' : '~'}`
    })
    const s = results[models[0]].grades.map((g) => g[i]).filter(Boolean).length * 2 > runs
    const h = results[models[1]].grades.map((g) => g[i]).filter(Boolean).length * 2 > runs
    if (s !== h) disagree += 1
    console.log(`${String(c.number).padStart(3)}  ${c.english_word.padEnd(13)} ${c.correct_answer.padEnd(12)} ${(c.student_answer || '(빈칸)').padEnd(12)} ${c.expected ? '✓' : '✗'}     ${cells.join('     ')}  ${c.why}`)
  }
  console.log('─'.repeat(100))
  for (const m of models) {
    const avg = results[m].ms.reduce((a, b) => a + b, 0) / results[m].ms.length
    const costs = results[m].cost
    const cost = costs.every((value) => value != null)
      ? `$${costs.reduce<number>((sum, value) => sum + value!, 0).toFixed(6)}`
      : '미확인'
    console.log(`${short(m).padEnd(7)} 잠정 기대값 일치 ${acc[m] ?? 0}/${CASES.length}  평균 ${(avg / 1000).toFixed(1)}s  총비용 ${cost}${runs > 1 ? `  (${runs}회 중 답 바뀐 문항 ${flip[m] ?? 0}개)` : ''}`)
  }
  console.log(`두 모델 불일치: ${disagree}개`)
  console.log('\n범례: ✓/✗ = 모델 판정, ❌ = 기대와 다름, ~ = 반복 실행 간 답이 바뀜')
}

main().catch((e) => { console.error('❌', e); process.exit(1) })
