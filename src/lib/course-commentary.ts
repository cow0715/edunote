import type { PackageQuestion } from './course-package'
import type { ReadingBlock, RichText } from './course-reading-order'

const sentenceMarks = /([❶-❿⓫-⓴㉑-㉟㊱-㊿])/gu
const sentenceMark = /^[❶-❿⓫-⓴㉑-㉟㊱-㊿]$/u

export function commentaryPieces(value: string) {
  return value.split(sentenceMarks).filter(Boolean).map(text => ({ text, marker: sentenceMark.test(text) }))
}

export function richText(value?: RichText) {
  return value?.segments?.length ? value.segments.map(segment => segment.text).join('') : value?.text ?? ''
}

export function flattenCommentary(blocks: readonly ReadingBlock[]): ReadingBlock[] {
  return blocks.flatMap(block => [block, ...flattenCommentary(block.children ?? [])])
}

export function commentarySection(block: ReadingBlock) {
  const title = block.title?.replace(/\s/g, '').replace(/^▶/, '')
  if (block.role === 'passage') return 'passage'
  if (block.type === 'section') {
    if (title === '해석' || title === '지문해석') return 'translation'
    if (title === '어휘' || title === '단어장') return 'vocabulary'
    if (title === '선지판단') return 'judgement'
  }
  if (block.role === 'translation') return 'translation'
  if (block.role === 'vocabulary') return 'vocabulary'
  if (block.type === 'judge') return 'judgement'
  return undefined
}

export function commentaryChoice(value?: string) {
  const label = value?.trim()
  if (!label) return undefined
  if (/^[①-⑤]$/.test(label)) return '①②③④⑤'.indexOf(label) + 1
  if (/^[1-5]$/.test(label)) return Number(label)
  if (/^\([a-e]\)$/i.test(label)) return 'abcde'.indexOf(label[1].toLowerCase()) + 1
  return undefined
}

export function packageChoiceLabels(layout: {t:string;items?:{no?:string}[]}[]) {
  const choices = layout.find(block=>block.t==='choices' && block.items?.length===5)?.items
  return ['①','②','③','④','⑤'].map((fallback,i)=>{
    const marker=choices?.[i]?.no
    return commentaryChoice(marker)===i+1 ? marker! : fallback
  })
}

export function factualCommentary(type: string) {
  return ['purpose', 'mood', 'chart', 'content_match', 'notice', '도표', '안내문', '내용 일치', '내용 불일치',
    '목적', '글의 목적', '심경', '심경/분위기', '안내문/실용문', '실용문'].includes(type.trim())
}

export function providedPercent(value: unknown): number | null {
  if (typeof value !== 'number' && !(typeof value === 'string' && /^\d+(?:\.\d+)?\s*%?$/.test(value.trim()))) return null
  const number = typeof value === 'number' ? value : Number(String(value).replace('%', '').trim())
  return Number.isFinite(number) && number >= 0 && number <= 100 ? number : null
}

export function commentaryIncludesPaper(question:PackageQuestion) {
  const blocks = flattenCommentary(question.explanation?.reading_order ?? [])
  const hasChoices = question.layout.some(b=>b.t==='choices')
  return !question.layout.some(b=>b.t==='figure') && blocks.some(b=>b.role==='passage') &&
    blocks.some(b=>b.role==='stem' && b.questions.includes(question.seat)) &&
    (!hasChoices || blocks.some(b=>b.type==='choices' && b.questions.includes(question.seat)))
}
