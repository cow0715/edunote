import type { BookQuestionRef } from './types'
import { bookMetadataTags } from './source-format'

/** Count even damaged labels so they cannot disappear beside a valid one. */
export function bookSourceLabelStarts(text: string) {
  return [...text.matchAll(/[\[［【〔]\s*수\s*능\s*(?:특\s*강|완\s*성)/gu)].length
}

export type BookSourceLabel = { index: number; end: number; raw: string; ref: Omit<BookQuestionRef, 'label_page' | 'printed_answer'>; scope: string }

/** Print-to-PDF may place the parenthesis glyphs after the book name. Only
 * identity metadata is normalized; source passages and formatting are untouched. */
export function findBookSourceLabels(text: string): BookSourceLabel[] {
  const labels: BookSourceLabel[] = []
  for (const { raw, value: token, index, end } of bookMetadataTags(text)) {
    const value = token.replace(/[()]/gu, '')
    const english = value.match(/^수능특강영어(\d+)강(Gateway(?:(\d+)번)?|(\d+)번)$/i)
    const reading = value.match(/^수능특강(?:영독|영어독해연습)(?:(\d+)강|MiniTest(\d+)회)(\d+)번$/i)
    const types = value.match(/^수능완성유형편(\d+)강(?:Practice(?:(\d+)(?:번)?)?|(\d+)번)$/i)
    const practical = value.match(/^수능완성실전편(\d+)회(\d+)번$/)
    let ref: BookSourceLabel['ref'] | null = null, scope = ''
    if (english) {
      const chapter = Number(english[1]), section = english[2].toLowerCase().startsWith('gateway') ? 'gateway' : 'exercise'
      const number = Number(english[3] ?? english[4] ?? 1)
      ref = { key: `${chapter}:${section}:${number}`, chapter, section, number, label: `${chapter}강 ${section === 'gateway' ? 'Gateway ' : ''}${number}번` }
      scope = `english:${chapter}:${section}`
    } else if (reading) {
      const mini = !!reading[2], chapter = Number(reading[1] ?? reading[2]), number = Number(reading[3])
      const part = mini ? 'mini_test' : 'chapter'
      ref = { key: `reading:${part}:${chapter}:${number}`, chapter, section: 'exercise', number,
        source_kind: part, label: `${mini ? 'Mini Test ' + chapter + '회' : chapter + '강'} ${number}번` }
      scope = `reading:${part}:${chapter}`
    } else if (types) {
      const chapter = Number(types[1]), section = types[3] ? 'exercise' : 'practice', number = Number(types[3] ?? types[2] ?? 1)
      ref = { key: `suwan:type:${chapter}:${section}:${number}`, chapter, section, number, source_kind: 'type',
        label: `유형편 ${chapter}강 ${section === 'practice' ? 'Practice ' : ''}${number}번` }
      scope = `suwan:type:${chapter}:${section}`
    } else if (practical) {
      const chapter = Number(practical[1]), number = Number(practical[2])
      ref = { key: `suwan:practical:${chapter}:${number}`, chapter, section: 'exercise', number, source_kind: 'practical', label: `실전편 ${chapter}회 ${number}번` }
      scope = `suwan:practical:${chapter}`
    }
    if (ref && Number.isSafeInteger(ref.chapter) && ref.chapter > 0 && Number.isSafeInteger(ref.number) && ref.number > 0) {
      labels.push({ index, end, raw, ref, scope })
    }
  }
  return labels
}

export function bookRangeHeading(text: string) {
  const tag = bookMetadataTags(text)[0]
  if (!tag || text.slice(0, tag.index).trim()) return null
  const range = tag.value.match(/^(\d{1,3})[~～∼–-](\d{1,3})$/u)
  if (!range || Number(range[1]) < 1 || Number(range[1]) >= Number(range[2])) return null
  return { start: Number(range[1]), end: Number(range[2]), following: text.slice(tag.end) }
}

const independent = /^(?:다음빈칸|주어진글다음|글의흐름)/u
/** A range heading can cover independent blank/order questions. It becomes a
 * shared passage only when the printed instruction says to read one text. */
export function bookSharedRange(text: string) {
  for (const tag of bookMetadataTags(text)) {
    if (!/^\d/.test(tag.value) || text.slice(text.lastIndexOf('\n', tag.index) + 1, tag.index).trim()) continue
    const range = bookRangeHeading(text.slice(tag.index))
    if (!range) continue
    const follow = range.following.replace(/\s/gu, '')
    if (independent.test(follow)) continue
    if (follow.startsWith('다음글') || /^[ \t]*(?:\r?\n|$)/u.test(range.following)) return { start: range.start, end: range.end }
  }
  return null
}

export function bookQuestionPageStart(prefix: string) {
  if (!prefix.trim()) return true
  // Preserve an English sentence/choice continued before the next label.
  // Only known book furniture and independent-question instructions may precede it.
  const withoutBookHeader = prefix.replace(/^\s*수능완성\s*[(（]\s*실전\s*[)）]\s*(?:\n|$)/, '').trim()
  if (!withoutBookHeader) return true
  const range = bookRangeHeading(withoutBookHeader)
  const instruction = range?.following.replace(/\s/gu, '') ?? ''
  return independent.test(instruction) && /^[가-힣,.?]+$/u.test(instruction)
}
