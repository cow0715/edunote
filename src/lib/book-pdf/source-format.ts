/** Interpret only bounded, paired metadata spans. Never normalize body text,
 * glyph positions or the indices used to prove ownership of source characters. */
const pairs: Record<string, string> = { '[': ']', '［': '］', '【': '】', '〔': '〕' }
const fieldRoles = { 정답: 'answer', 소재: 'intent', 해석: 'translation', 해설: 'solution', 풀이: 'solution', 어휘: 'vocabulary' } as const
export const BOOK_ANSWER_SYMBOLS = /[①②③④⑤❶❷❸❹❺1-5１-５]/gu
export function bookAnswerValue(symbol: string) {
  if (symbol.length !== 1) return 0
  const n = '①②③④⑤❶❷❸❹❺12345１２３４５'.indexOf(symbol)
  return n < 0 ? 0 : n % 5 + 1
}

export function bookMetadataTags(text: string) {
  const tags = []
  for (const m of text.matchAll(/([\[［【〔])([^\[\]［］【】〔〕]{1,112})([\]］】〕])/gu)) {
    if (pairs[m[1]] !== m[3]) continue
    const value = m[2].replace(/\s/gu, '').replace(/[Ａ-Ｚａ-ｚ０-９（）：]/gu, c => c.normalize('NFKC'))
    const inline = value.match(/^정답:?([①②③④⑤❶❷❸❹❺1-5])(?:번)?$/u)
    const name = inline ? '정답' : value.replace(/:$/u, '')
    const field = Object.hasOwn(fieldRoles, name) ? fieldRoles[name as keyof typeof fieldRoles] : null
    tags.push({ raw: m[0], index: m.index, end: m.index + m[0].length, value, field, name, inline: inline?.[1] })
  }
  return tags
}

/** Do not take the first digit of 12, a list, or multiple marked answers. */
export function printedBookAnswer(tag: ReturnType<typeof bookMetadataTags>[number], following: string) {
  if (tag.field !== 'answer') return null
  const match = tag.inline ? null : following.match(/^\s*[:：]?\s*([①②③④⑤❶❷❸❹❺1-5１-５])(?:번)?/u)
  const symbol = tag.inline ?? match?.[1]
  if (!symbol) return null
  const rest = following.slice(match?.[0].length ?? 0)
  if (/^[ \t]*(?:(?:[,/·+]|및|또는)[ \t]*)?[①-⑳❶-❿0-9０-９]/u.test(rest)) return null
  return bookAnswerValue(symbol)
}

/** A diagnostic view for coverage comparisons only. */
export function bookFieldText(text: string) {
  let cursor = 0, result = ''
  for (const tag of bookMetadataTags(text)) {
    if (!tag.field) continue
    result += text.slice(cursor, tag.index) + '[' + tag.name + ']' + (tag.inline ?? '')
    cursor = tag.end
  }
  return result + text.slice(cursor)
}
