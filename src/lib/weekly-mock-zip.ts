import { crc32 } from 'node:zlib'
import { createHash } from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'
import { unzipSync } from 'fflate'
import Ajv from 'ajv'
import schema from '../../contracts/weekly-mock/contract.schema.json'
import releaseSchema from '../../contracts/weekly-mock/release.schema.json'
import { sourceIdentity } from './materials/source-links'
import { ZIP_LIMIT, type MockPreview } from './weekly-mock'

type Block = {
  id: string
  type: string
  questions: number[]
  text?: string
  children?: Block[]
  items?: { question: number; answer: string }[]
  question?: number
  answer?: string
}
type Item = {
  seat: number
  question_number: number
  answer: string
  points: number | null
  source_exam_key: string
  source_key: string
  source_group_key: string | null
  passage: string
  question_text: string
  question_type: string
  choices: string[]
  layout: { t: string; svg?: string; no?: string; html?: string }[]
  explanation: {
    extensions?: { answer_only?: boolean }
    unit: string
    text: string
    answer: string[]
    reading_order: Block[]
    solution?: Block[] | null
  }
}
type Paper = {
  material: {
    kind: 'half_mock' | 'full_mock'
    set: number
    form?: string | null
    title: string
    pdf: string
    commentary: { pdf: string; answer_table: { columns: string[]; rows: string[][] }[] }
  }
  style: {
    tokens?: unknown
    text_styles: Record<string, unknown>
    web_css?: string
    fonts_css?: string
    render_js?: string
    exam?: { css?: string; fonts?: { file?: string }[] }
    commentary?: { css?: string; fonts?: { file?: string }[] }
  }
  exams: { source_exam_key: string }[]
  items: Item[]
  warnings: unknown[]
}
type Manifest = {
  revision: number
  contract_version: string
  material_id: string
  files_sha256: Record<string, string>
  expected_count: number
  expected_answers?: string[]
  exam_file: string
  commentary_file: string
}
const ajv = new Ajv({ strict: false, ownProperties: true })
// Publication validates identity strictly. At intake its failure affects only the
// optional source link. Preserve the unmodified document, including unknown fields.
const intakeSchema = structuredClone(schema)
Object.assign(intakeSchema.properties.exams.items.properties, { identity: true })
const valid = ajv.compile<Paper>(intakeSchema)
const validRelease = ajv.compile<Manifest>(releaseSchema)
export class ImportError extends Error {
  constructor(
    message: string,
    readonly code: 'missing_data' | 'invalid_ex2' = 'invalid_ex2',
  ) {
    super(message)
  }
}
function check(ok: unknown, msg: string): asserts ok {
  if (!ok) throw new ImportError(msg)
}
const hash = (b: Uint8Array | string) => createHash('sha256').update(b).digest('hex')
const mark = (q: Item) => '①②③④⑤'[Number(q.answer) - 1]

function readArchive(bytes: Uint8Array) {
  check(bytes.length <= ZIP_LIMIT, '32MB 이하의 ZIP을 선택해 주세요.')
  let size = 0
  // fflate does not verify checksums. Read the central directory alongside
  // its filter and check each expanded entry (including legacy packages).
  const view = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const end = view.lastIndexOf(Buffer.from([80, 75, 5, 6]), bytes.length - 22)
  check(end >= 0 && end + 22 + view.readUInt16LE(end + 20) === view.length, 'ZIP 끝 부분이 손상됐습니다.')
  let offset = view.readUInt32LE(end + 16)
  const checksums = new Map<string, number>()
  const names = new Set<string>()
  const files = unzipSync(bytes, {
    filter(entry) {
      check(
        view.readUInt32LE(offset) === 0x02014b50 && !(view.readUInt16LE(offset + 8) & 1),
        '손상되거나 암호화된 ZIP은 읽을 수 없습니다.',
      )
      if (!entry.name.endsWith('/')) checksums.set(entry.name, view.readUInt32LE(offset + 16))
      const attributes = view.readUInt32LE(offset + 38)
      offset +=
        46 + view.readUInt16LE(offset + 28) + view.readUInt16LE(offset + 30) + view.readUInt16LE(offset + 32)
      const path = entry.name.replace(/\/$/, '')
      const key = path.toLowerCase()
      check(
        attributes >>> 28 !== 10 && (entry.compression !== 0 || entry.size === entry.originalSize),
        '지원하지 않는 ZIP 항목입니다.',
      )
      size += entry.originalSize
      check(size <= 64 * 1024 * 1024 && names.size < 4096, '압축 해제 한도를 초과했습니다.')
      check(
        !names.has(key) &&
          !/[\\:\0]/.test(path) &&
          path.split('/').every((p) => p && !['.', '..', '__proto__'].includes(p)),
        '중복되거나 잘못된 ZIP 경로입니다.',
      )
      names.add(key)
      return !entry.name.endsWith('/')
    },
  })
  check(offset === end && names.size === view.readUInt16LE(end + 10), 'ZIP 목록이 올바르지 않습니다.')
  for (const [name, crc] of checksums)
    check(crc32(files[name]) === crc, '손상된 ZIP 파일입니다. 다시 내려받아 주세요.')
  const entries = Object.keys(files)
  const roots = entries.filter((s) => /(^|\/)data\.json$/.test(s))
  if (!roots.length)
    throw new ImportError('edunote/data.json이 필요합니다. EX2로 다시 내보내 주세요.', 'missing_data')
  check(
    roots.length === 1 && /^(?:[^/]+\/)?edunote\/data\.json$/.test(roots[0]),
    '한 회차의 edunote/data.json이 필요합니다. EX2로 다시 내보내 주세요.',
  )
  const root = roots[0].slice(0, -9)
  check(
    entries.every((s) => s.startsWith(root)),
    'edunote 폴더 밖에 파일이 있습니다.',
  )
  const digests = Object.fromEntries(
    entries.filter((s) => s !== root + 'release.json').map((s) => [s.slice(root.length), hash(files[s])]),
  )
  function json(name: string): unknown {
    const b = files[root + name]
    check(b.length <= 12 * 1024 * 1024, 'JSON이 12MB를 초과했습니다.')
    return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(b))
  }
  const data = json('data.json')
  check(
    valid(data),
    'EX2 형식 오류 ' +
      (valid.errors?.[0]?.instancePath || 'data.json') +
      ' ' +
      (valid.errors?.[0]?.message ?? ''),
  )
  let release: Manifest | null = null
  if (files[root + 'release.json']) {
    const meta = json('release.json')
    check(validRelease(meta), 'release.json의 계약 버전과 필수 값을 확인해 주세요.')
    check(isDeepStrictEqual(meta.files_sha256, digests), '파일 목록 또는 SHA-256 불일치')
    release = meta
  }
  const s = data.style
  const refs = [s.web_css, s.fonts_css, s.render_js]
  for (const group of [s.exam, s.commentary])
    if (group) refs.push(group.css, ...(group.fonts ?? []).map((font) => font.file))
  check(
    refs.every((ref) => ref === undefined || Object.hasOwn(digests, ref)),
    '서식 또는 글꼴 파일이 누락됐습니다.',
  )
  const figures = new Map<string, Uint8Array>()
  for (const q of data.items)
    for (const block of q.layout) {
      if (block.t !== 'figure') continue
      const path = block.svg
      check(
        typeof path === 'string' && /^[\w./-]+\.svg$/i.test(path) && Object.hasOwn(digests, path),
        q.seat + '번 도표 파일이 없거나 경로가 잘못됐습니다.',
      )
      if (figures.has(path)) continue
      const file = files[root + path]
      check(
        /<svg[\s>]/i.test(new TextDecoder('utf-8', { fatal: true }).decode(file)),
        q.seat + '번 SVG 도표를 확인해 주세요.',
      )
      figures.set(path, file)
    }
  // Ignore the outer directory and ZIP metadata, but protect the complete export.
  const members = Object.keys(digests)
    .sort()
    .map((name) => [name, digests[name]])
  if (release) members.push(['release.json', hash(files[root + 'release.json'])])
  return {
    data,
    release,
    figures,
    documentBytes: files[root + 'data.json'].length,
    contentHash: hash(JSON.stringify(members)),
  }
}

function checkStyles(value: unknown, styles: Paper['style']['text_styles']) {
  if (Array.isArray(value)) {
    value.forEach((v) => checkStyles(v, styles))
    return
  }
  if (!value || typeof value !== 'object') return
  const obj = value as Record<string, unknown>
  if ('segments' in obj) {
    const reason = '해설의 강조 구간 또는 글자 서식이 올바르지 않습니다.'
    check(Array.isArray(obj.segments), reason)
    const text = obj.segments
      .map((s) => {
        check(typeof s.text === 'string' && Object.hasOwn(styles, s.style), reason)
        return s.text
      })
      .join('')
    if ('text' in obj) check(text === obj.text, reason)
  }
  for (const [key, v] of Object.entries(obj)) if (key !== 'extensions') checkStyles(v, styles)
}

// Only the producer's plain speaker label and blank are supported. Never render ZIP HTML.
function responseLabel(html?: string) {
  return typeof html === 'string'
    ? html.match(/^\s*([\p{L} .’'-]{1,48}):\s*<blank\s*\/>\s*$/u)?.[1].trim()
    : undefined
}

function verifyBlocks(q: Item, members: Item[]) {
  const e = q.explanation
  const ids = new Set<string>(),
    answers = new Set<number>(),
    stems = new Set<number>()
  const bySeat = new Map(members.map((m) => [m.seat, mark(m)]))
  const reason = e.unit + '번 해설과 정답이 일치하지 않습니다.'
  function visit(block: Block) {
    check(!ids.has(block.id) && block.questions.every((n) => bySeat.has(n)), reason)
    ids.add(block.id)
    if (block.type === 'stem' && block.questions.length === 1) stems.add(block.questions[0])
    if (block.type === 'answer') {
      const rows = block.items ?? []
      for (const row of rows) {
        check(
          block.questions.includes(row.question) &&
            !answers.has(row.question) &&
            bySeat.get(row.question) === row.answer,
          reason,
        )
        answers.add(row.question)
      }
      if (block.text !== undefined) {
        check((block.text.match(/[①-⑤]/g) ?? []).join('') === rows.map((r) => r.answer).join(''), reason)
        const shown = [...block.text.matchAll(/(\d+)\s*번\s*[:：]?\s*([①-⑤])/g)]
        if (shown.length)
          check(
            shown.length === rows.length &&
              shown.every((m, i) => +m[1] === rows[i].question && m[2] === rows[i].answer),
            reason,
          )
      }
    }
    if (block.type === 'solution' && block.answer)
      check(
        block.question &&
          block.questions.includes(block.question) &&
          block.answer === bySeat.get(block.question),
        reason,
      )
    block.children?.forEach(visit)
  }
  e.reading_order.forEach(visit)
  check(
    answers.size === members.length &&
      stems.size === members.length &&
      isDeepStrictEqual(e.answer, members.map(mark)),
    reason,
  )
  for (const sol of e.solution ?? [])
    if (sol.answer) check(bySeat.get(Number(sol.question)) === sol.answer, reason)
}

function parse(bytes: Uint8Array) {
  const archive = readArchive(bytes)
  const { data, release } = archive
  const m = data.material
  const full = m.kind === 'full_mock'
  if (full) check(data.items.length === 45, '풀 모의고사는 1~45번 문항이 모두 필요합니다.')
  const form = m.form?.trim().toUpperCase() ?? ''
  check(
    (full || form) && form.length <= 20 && m.set <= 9999 && data.items.length <= 200,
    '회차·형 또는 문항 수를 확인해 주세요.',
  )
  const qs = [...data.items].sort((a, b) => a.seat - b.seat)
  const warnings = new Set<string>()
  if (data.exams.some((exam) => sourceIdentity(exam).invalid))
    warnings.add('원출처 식별 정보가 잘못됐거나 서로 다릅니다. 해당 출처는 자동 연결하지 않습니다.')
  if (!release) warnings.add('이전 EX2 자료입니다. 회차·형과 정답을 원본과 대조해 주세요.')
  else {
    check(release.expected_count === qs.length, '조판 문항 수 불일치')
    if (release.expected_answers)
      check(
        isDeepStrictEqual(
          release.expected_answers,
          qs.map((q) => q.answer),
        ),
        '조판 정답과 불일치',
      )
    else warnings.add('별도 정답표 대조가 필요합니다.')
    check(
      release.exam_file !== release.commentary_file &&
        release.exam_file !== m.commentary.pdf &&
        release.commentary_file !== m.pdf,
      '문제지·해설지 연결 오류',
    )
    if (release.exam_file !== m.pdf || release.commentary_file !== m.commentary.pdf)
      warnings.add('내보내기와 원본 파일명이 다릅니다.')
    const id = release.material_id.match(/-(half|full)-(\d+)-([^-]+)$/i)
    if (id)
      check(
        id[1].toLowerCase() === (full ? 'full' : 'half') && +id[2] === m.set && id[3].toUpperCase() === form,
        '자료 ID와 종류·회차·형 불일치',
      )
  }
  check(m.pdf !== m.commentary.pdf, '문제지와 해설지 파일명을 확인해 주세요.')
  if (data.warnings.length) warnings.add('제작 도구 경고 ' + data.warnings.length + '건을 확인해 주세요.')
  const seen = new Set<number>()
  for (const table of m.commentary.answer_table) {
    const labels = table.columns.map((c) => c.replace(/\s/g, ''))
    // Some full papers print only the seat. Never infer a different source number.
    const seatOnly = full && !labels.includes('수능번호')
    const keys = ['번호', seatOnly ? '번호' : '수능번호', '정답'].map((k) => labels.indexOf(k))
    check(
      keys.every((i) => i >= 0 && labels.lastIndexOf(labels[i]) === i),
      '정답표 열 확인 필요',
    )
    for (const row of table.rows) {
      const [seat, src, a] = keys.map((i) => row[i]?.trim())
      const q = qs[Number(seat) - 1]
      check(
        row.length === labels.length &&
          q &&
          String(q.seat) === seat &&
          !seen.has(q.seat) &&
          src.replace(/\s*번$/, '') === String(q.question_number) &&
          a === mark(q),
        '정답표 불일치 · 시험지 ' + seat + '번',
      )
      seen.add(q.seat)
    }
  }
  check(seen.size === qs.length, '정답표 누락')
  const sources = new Set<string>()
  const units = new Set<string>(),
    groups = new Map<string, string>()
  const exams = new Set(data.exams.map((x) => x.source_exam_key))
  check(exams.size === data.exams.length, '원출처 중복')
  for (const [i, q] of qs.entries()) {
    const source = JSON.stringify([q.source_exam_key, q.source_key])
    if (sources.has(source)) warnings.add('같은 원출처를 쓰는 문항을 확인해 주세요.')
    sources.add(source)
    if (
      q.layout.some(
        (x) => !['stem', 'paras', 'footnote', 'choices', 'box', 'arrow', 'set_header', 'label', 'figure'].includes(x.t) &&
          !(x.t === 'response' && responseLabel(x.html)),
      )
    )
      warnings.add('새 문제 서식이 있어 표시 내용을 확인해야 합니다.')
    if (q.layout.filter((b) => b.t === 'response').length > 1)
      warnings.add(q.seat + '번 응답란이 여러 개입니다. 원본을 확인해 주세요.')
    const unit = q.explanation.unit
    const [first, last = first] = unit.split('-').map(Number)
    const stems = q.layout.filter((b) => b.t === 'stem')
    check(
      q.seat === i + 1 &&
        exams.has(q.source_exam_key) &&
        stems.length === 1 &&
        String(stems[0].no).replace(/\.$/, '') === String(q.seat),
      i + 1 + '번 문항 번호 또는 출처 불일치',
    )
    const points = stems[0].html?.match(/\[(\d+)점\]/)
    if (points && q.points !== null) check(Number(points[1]) === q.points, q.seat + '번 표시 배점 불일치')
    if (!(full && q.seat <= 17) && !q.passage.trim()) warnings.add('지문이 비어 있는 문항이 있습니다.')
    if (q.points === null) warnings.add('배점 미확정 문항이 있습니다.')
    check(
      first <= q.seat && last >= q.seat && last <= qs.length && (first === last || q.source_group_key),
      '공통 지문 범위 오류',
    )
    if (q.source_group_key) {
      const key = JSON.stringify([q.source_exam_key, q.source_group_key])
      check(!groups.has(key) || groups.get(key) === unit, '공통 지문 연결 오류')
      groups.set(key, unit)
    }
    if (units.has(unit)) continue
    units.add(unit)
    const members = qs.slice(first - 1, last)
    check(
      members.every(
        (x) =>
          x.passage === q.passage &&
          x.source_exam_key === q.source_exam_key &&
          x.source_group_key === q.source_group_key &&
          isDeepStrictEqual(x.explanation, q.explanation),
      ),
      unit + '번 공통 해설 불일치',
    )
    checkStyles(q.explanation.reading_order, data.style.text_styles)
    verifyBlocks(q, members)
  }
  const items = qs.map((q) => ({
    seat: q.seat,
    original: q.question_number,
    answer: Number(q.answer),
    points: q.points,
    type: q.question_type,
    stem: q.question_text,
    passage: q.passage,
    choices: q.choices,
    unit: q.explanation.unit,
    explanation: q.explanation.text,
  }))
  const total = items.some((x) => x.points === null) ? null : items.reduce((s, x) => s + (x.points ?? 0), 0)
  if (full) {
    warnings.add('풀 EX2 시범 지원 중입니다. 듣기 1~17번과 공통 지문, 정답표를 원본과 대조해 주세요.')
    if (total !== null && total !== 100)
      warnings.add('배점 합계가 100점과 다릅니다. 채점 전에 확인해 주세요.')
  } else if (items.length !== 12) {
    warnings.add('수능반 하프 기준은 12문항입니다. 문항 수를 확인해 주세요.')
  }
  if (items.some((q) => q.points !== null && ![2, 3].includes(q.points)))
    warnings.add('2점·3점 이외의 배점이 있습니다.')
  const preview: MockPreview = {
    kind: m.kind,
    title: m.title,
    number: m.set,
    form,
    paper: m.pdf,
    commentary: m.commentary.pdf,
    externalId: release?.material_id ?? null,
    fingerprint: hash(JSON.stringify(full ? [m.kind, m.set, form, items] : [m.set, form, items])),
    warnings: [...warnings],
    units: units.size,
    total,
    revision: release?.revision,
    answersMatched: !!release?.expected_answers,
    // Keep display metadata outside the historical duplicate-detection fingerprint.
    items: items.map((item, i) => {
      const q = qs[i]
      const figures = q.layout.flatMap((b) => b.t === 'figure' && b.svg ? [b.svg] : [])
      const response = responseLabel(q.layout.find((b) => b.t === 'response')?.html)
      return {
        ...item,
        ...(q.explanation.extensions?.answer_only === true ? { answerOnly: true } : {}),
        ...(figures.length ? { figures } : {}),
        ...(response ? { response } : {}),
      }
    }),
  }
  return { preview, ...archive, sha256: hash(bytes) }
}

export function parseWeeklyMock(bytes: Uint8Array) {
  try {
    return parse(bytes)
  } catch (e) {
    if (e instanceof ImportError) throw e
    throw new ImportError('ZIP 또는 EX2 데이터가 손상되었습니다. 원본에서 다시 내보내 주세요.')
  }
}
