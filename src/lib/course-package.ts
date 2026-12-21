import { readingBlockSchema, textStylesSchema } from './course-reading-order'
import { z } from 'zod'
import { QUESTION_TYPE_LABELS } from '@/components/exam-bank/constants'

const text = z.string()
const line = z.object({ cls: text.optional(), html: text })
const simple = z.object({ t: z.enum(['stem', 'set_header', 'response', 'other']), html: text })
const layoutBlock = z.union([
  simple,
  z.object({ t: z.enum(['label', 'arrow', 'note']), text }),
  z.object({ t: z.enum(['box', 'paras']), role: text.optional(), paras: z.array(line) }),
  z.object({ t: z.literal('footnote'), lines: z.array(text) }),
  z.object({ t: z.literal('choices'), layout: z.literal('grid'), cols: z.number().int().min(1).max(5),
    items: z.array(z.object({ no: text, html: text })).min(1) }),
  z.object({ t: z.literal('choices'), layout: z.literal('summary'), head: z.array(text),
    items: z.array(z.object({ no: text, a: text, b: text })).min(1) }),
  z.object({ t: z.literal('figure'), svg: text.regex(/^[\w./-]+\.svg$/i).refine(path => !path.startsWith('/') && !path.split('/').includes('..')) }),
])

const explanation = z.object({
  reading_order:z.array(readingBlockSchema).optional(),
  unit: text.regex(/^\d+(?:-\d+)?$/), answer: z.array(z.union([text,z.number()])),
  translation: z.json().optional(), vocabulary: z.json().optional(), eye: z.json().optional(),
  solution: z.json().optional(), text: text.optional(),
})
const itemSchema = z.object({
  seat: z.number().int(), question_type: text.trim().min(1), answer: z.union([z.number(),text]),
  points: z.union([z.literal(2),z.literal(3)]), source_key: text.optional(), source_group_key: text.nullish(),
  correct_rate: z.union([z.number(),text]).nullish().catch(null),
  choice_rates: z.array(z.union([z.number(),text]).nullable().catch(null)).max(5).nullish().catch(null),
  layout: z.array(layoutBlock).min(1), explanation,
})
const token = z.object({ font_size_pt: z.number().positive().optional(), line_height: z.number().positive().nullish(),
  text_indent_mm: z.number().nullish(), min_width_mm: z.number().nullish(), border_mm: z.number().nullish() })
const schema = z.object({
  format: z.literal('chu-typeset-export'), version: z.literal(1),
  material: z.object({ kind: z.enum(['half_mock','full_mock']), name: text.trim().min(1).max(200), title: text.trim().min(1).max(200) }),
  warnings: z.array(text).default([]), style: z.object({ tokens: z.record(text,token), text_styles:textStylesSchema.optional() }).optional(),
  items: z.array(itemSchema).min(12).max(45),
})

export type PackageQuestion = z.infer<typeof itemSchema>
export type PackageTokens = Record<string,z.infer<typeof token>>
export const PACKAGE_BYTE_LIMIT = 4_000_000

export function parseCoursePackage(input: unknown) {
  const parsed = schema.safeParse(input)
  if (!parsed.success) {
    const issue = parsed.error.issues[0]
    throw new Error('패키지 형식을 확인해 주세요 (' + issue.path.join('.') + ').')
  }
  const { material, style, warnings, items } = parsed.data
  const size = material.kind === 'half_mock' ? 12 : 45
  if (items.length !== size) throw new Error(size+'문항이 필요합니다.')
  const fatal = warnings.find(message => /정답|없는 자리|조각 없음/.test(message))
  if (fatal) throw new Error('조판 경고를 수정해 주세요. '+fatal)
  items.sort((a,b) => a.seat-b.seat)
  const keys = items.map((item,index) => {
    const seat = index + 1
    const unit = item.explanation.unit.split('-').map(Number)
    const first = unit[0], last = unit[1] ?? first
    const answers = item.explanation.answer
    const answer = Number(item.answer)
    const commentAnswer = String(answers[seat-first]).normalize('NFKC')
    if (item.seat !== seat || first < 1 || last > size || seat < first || seat > last || answers.length !== last-first+1 ||
        !/^[1-5]$/.test(String(item.answer)) || commentAnswer !== String(answer)) {
      throw new Error(seat+'번 문항 번호 또는 해설 정답이 정답표와 일치하지 않습니다.')
    }
    const content = item.explanation
    if (![content.reading_order,content.translation,content.eye,content.solution,content.vocabulary].some(hasContent) && !content.text?.trim()) {
      throw new Error(seat+'번 해설이 비어 있습니다.')
    }
    return { answer, points:item.points, type:Object.hasOwn(QUESTION_TYPE_LABELS,item.question_type) ? QUESTION_TYPE_LABELS[item.question_type] : item.question_type }
  })
  if (size === 45 && keys.reduce((sum,q) => sum+q.points,0) !== 100) throw new Error('풀 모의고사의 배점 합계는 100점이어야 합니다.')
  const figures = [...new Set(items.flatMap(q => q.layout.flatMap(b => b.t === 'figure' ? [b.svg] : [])))]
  return { material, keys, items, textStyles:style?.text_styles, tokens: style?.tokens ?? {}, figures, warnings }
}

export function hasContent(value: unknown): boolean {
  if (typeof value === 'string') return !!value.trim()
  if (typeof value === 'number') return true
  return !!value && typeof value === 'object' && Object.values(value).some(hasContent)
}

