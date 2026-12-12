import type { CSSProperties, ReactNode } from 'react'
import type { ReadingBlock, RichText, TextStyles, BlockBox } from '@/lib/course-reading-order'
import css from './ordered-commentary.module.css'

function borders(box?:BlockBox):CSSProperties {
  const edge = (v:BlockBox['border_top']) => v && [v.width_px+'px',v.style ?? 'solid',v.color].join(' ')
  return {backgroundColor:box?.background_color,borderTop:edge(box?.border_top),borderRight:edge(box?.border_right),
    borderBottom:edge(box?.border_bottom),borderLeft:edge(box?.border_left)}
}
function textStyle(s:TextStyles[string]):CSSProperties {
  return {color:s.color, backgroundColor:s.background_color,fontWeight:s.font_weight,fontFamily:s.font_family,
    fontStyle:s.font_style,fontSize:s.font_size_pt ? s.font_size_pt/10+'rem' : undefined}
}

export function OrderedCommentary({blocks,styles,unit}:{blocks:ReadingBlock[]; styles:TextStyles;unit:string}) {
  function rich(value?:RichText) {
    if (!value?.segments) return value?.text
    return value.segments.map((seg,i)=>{
      const style=styles[seg.style]
      let content:ReactNode=seg.text
      for (const line of style?.lines ?? []) {
        content=<span style={{textDecorationLine:'underline',textDecorationColor:line.color,textDecorationStyle:line.style,
          textDecorationThickness:line.thickness_px,textUnderlineOffset:line.offset_px,textDecorationSkipInk:'none'}}>{content}</span>
      }
      return <span key={i} data-style={seg.style} style={style && textStyle(style)}>{content}</span>
    })
  }
  function block(b:ReadingBlock):ReactNode {
    let content:ReactNode
    switch(b.type) {
      case 'section': case 'box':
        content=<>{b.title && <h3>{b.title}</h3>}{b.children?.map(block)}</>
        break
      case 'table':
        content=<table aria-label={b.role==='vocabulary'?'어휘':b.title}><tbody>{b.rows?.map((row,i)=>Array.isArray(row) &&
          <tr key={i}>{row.map((cell,j)=><td key={j}>{rich(cell)}</td>)}</tr>)}</tbody></table>
        break
      case 'chips': case 'choices': case 'footnote':
        content=<div className={css.items} data-layout={b.layout}>{b.items?.map((item,i)=><div key={i} style={borders(item.box)}>
          {item.no && <span>{item.no} </span>}{rich(item)}</div>)}</div>
        break
      case 'fx_table':
        content=<>{b.rows?.map((row,i)=>!Array.isArray(row) && <div className={css.fx} key={i}><b>{row.key}</b><p>{rich(row)}</p></div>)}
          {b.fx_line && <p>{rich(b.fx_line.formula)} {b.fx_line.arrow} {b.fx_line.answer}</p>}</>
        break
      case 'judge':
        content=b.rows?.map((row,i)=>!Array.isArray(row) && <div className={css.verdict} key={i} data-correct={row.correct || undefined}>
          {row.no && <b>{row.no}</b>}<div>{[row.en,row.ko,row.why].map((v,j)=>v && <p key={j}>{rich(v)}</p>)}</div></div>)
        break
      case 'solution':
        content=<><h4>{rich(b.head)}</h4>{b.reasons?.map((v,i)=><p key={i}>{rich(v)}</p>)}</>
        break
      case 'answer':
        content=<><b>{b.title} </b>{rich(b)}</>
        break
      default:
        content=<>{b.marker && <b>{b.marker} </b>}{rich(b)}</>
    }
    return <div key={b.id} data-block={b.id} data-type={b.type} data-role={b.role} data-page={b.page}
      data-questions={b.questions.join(',')} style={borders(b.box)}>{content}</div>
  }
  return <section aria-label={'해설 '+unit+'번'} className={css.sheet}>{blocks.map(block)}</section>
}
