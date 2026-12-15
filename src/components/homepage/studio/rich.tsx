import { Fragment } from 'react'
import { pieces, type Body } from './format'
import { safeLink } from './model'

export function Rich({ body, start = 0, value = body.text }: { body: Body; start?: number; value?: string }) {
  if (!body.formats?.length) return value
  return pieces(body, start, start + value.length).map(({ value, style }, i) => {
    const href = style?.href && safeLink(style.href)
    const text = style?.bold ? <b>{value}</b> : value
    const child = style?.accent ? <em className="hp-accent">{text}</em> : text
    return href ? <a key={i} className="hp-inline" href={href} target="_blank" rel="noopener noreferrer">{child}</a> : <Fragment key={i}>{child}</Fragment>
  })
}
