import type { JSONContent } from '@tiptap/core'
import { safeLink } from './model'

export type Format = { from: number; to: number; bold?: boolean; accent?: boolean; href?: string; bullet?: boolean }
export type Body = { text: string; formats?: Format[] }

// Keep the existing plain text for search, older clients and layout rules.
export function serialize(doc: JSONContent): Body {
  let text = ''
  const formats: Format[] = []
  let first = true
  function line(bullet: boolean) {
    if (!first) text += '\n'
    first = false
    if (bullet) {
      formats.push({ from: text.length, to: text.length + 2, bullet: true })
      text += '• '
    }
  }
  function visit(node: JSONContent, bullet = false) {
    if (node.type === 'paragraph' || node.type === 'hardBreak') line(bullet)
    if (node.type === 'text') {
      const from = text.length
      text += node.text || ''
      const range: Format = { from, to: text.length }
      for (const mark of node.marks || []) {
        if (mark.type === 'bold') range.bold = true
        if (mark.type === 'accent') range.accent = true
        if (mark.type === 'link') range.href = safeLink(mark.attrs?.href) || undefined
      }
      if (range.bold || range.accent || range.href) formats.push(range)
    }
    node.content?.forEach(child => visit(child, node.type === 'listItem'))
  }
  visit(doc)
  return { text, formats: formats.length ? formats : undefined }
}

export function pieces({ text, formats }: Body, start = 0, end = text.length) {
  const result: { value: string; style?: Format }[] = []
  let cursor = start
  for (const range of formats || []) {
    if (range.to <= cursor || range.from >= end) continue
    if (range.from > cursor) result.push({ value: text.slice(cursor, range.from) })
    result.push({ value: text.slice(Math.max(cursor, range.from), Math.min(end, range.to)), style: range })
    cursor = Math.min(end, range.to)
  }
  if (cursor < end) result.push({ value: text.slice(cursor, end) })
  return result
}

export function editorDoc(body: Body): JSONContent {
  const content: JSONContent[] = []
  let start = 0
  for (const line of body.text.split('\n')) {
    const parts = pieces(body, start, start + line.length)
    const bullet = parts[0]?.style?.bullet && parts[0].value === '• '
    if (bullet) parts.shift()
    const paragraph = { type: 'paragraph', content: parts.map(({ value, style }) => {
      const marks: NonNullable<JSONContent["marks"]> = []
      if (style?.bold) marks.push({ type: 'bold' })
      if (style?.accent) marks.push({ type: 'accent' })
      const href = safeLink(style?.href || '')
      if (href) marks.push({ type: 'link', attrs: { href } })
      return { type: 'text', text: value, marks }
    }) }
    if (bullet) {
      if (content.at(-1)?.type !== 'bulletList') content.push({ type: 'bulletList', content: [] })
      content.at(-1)?.content?.push({ type: 'listItem', content: [paragraph] })
    } else content.push(paragraph)
    start += line.length + 1
  }
  return { type: 'doc', content }
}
