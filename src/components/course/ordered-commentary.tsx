import { ActionControl } from '@/components/ui/interaction'
import type { CSSProperties, ReactNode } from 'react'
import type { ReadingBlock, RichText, TextStyles, BlockBox } from '@/lib/course-reading-order'
import type { PackageQuestion } from '@/lib/course-package'
import { commentaryChoice, commentaryPieces, commentarySection, factualCommentary, flattenCommentary, richText } from '@/lib/course-commentary'
import { CommentaryNavigation, type CommentaryDestination } from './commentary-navigation'
import { CommentaryStats } from './commentary-answer'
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

const navigationLabels = {passage:'원문',translation:'해석',vocabulary:'어휘',judgement:'선지 판단'}

export function OrderedCommentary({blocks, styles, question, mine, showOwnAnswer=true}: {
  blocks:ReadingBlock[]
  styles:TextStyles
  question:PackageQuestion
  mine?:number|null
  showOwnAnswer?:boolean
}) {
  const displayBlocks=factualCommentary(question.question_type)&&!question.explanation.unit.includes('-')
    ? blocks.filter(b=>!(b.type==='section' && /^(새로운세계,?맥락잡기|문장의의도|f\(x\)=ax\+b)$/i.test(b.title?.replace(/^\s*▶|\s/g,'')??'')))
    : blocks
  const flat = flattenCommentary(displayBlocks)
  const sources = flat.filter(block=>block.role==='passage')
  const markerCount = new Map<string,number>()
  for (const source of sources) for (const part of commentaryPieces(richText(source))) {
    if (part.marker) markerCount.set(part.text,(markerCount.get(part.text)??0)+1)
  }
  const targets = new Map<string,string>()
  const destinations:CommentaryDestination[] = []
  for (const [key,label] of Object.entries(navigationLabels)) {
    const first = flat.find(block=>commentarySection(block)===key)
    if(!first)continue
    targets.set(first.id,key)
    destinations.push({key,label})
  }
  const ownSolution=flat.find(b=>b.type==='solution' && b.questions.length===1 && b.questions[0]===question.seat)
  if(ownSolution){
    targets.set(ownSolution.id,'own')
    destinations.push({key:'own',label:question.seat+'번 풀이'})
  }
  const firstAnswer=flat.find(b=>b.type==='answer'&&(b.questions.includes(question.seat)||!b.questions.length))
  const authoredRateLines=flat.map(richText).filter(text=>/^\s*(?:\d+번\s*)?(?:정답률|선택률)/u.test(text))
  const stats=<CommentaryStats question={question}
    hideCorrect={authoredRateLines.some(text=>text.includes('정답률'))}
    hideChoices={authoredRateLines.some(text=>text.includes('선택률'))}/>

  function linked(value:string, source=false) {
    return commentaryPieces(value).map(({text,marker},i)=>{
      if(!marker||markerCount.get(text)!==1)return text
      if(source)return <span key={i} tabIndex={-1} data-commentary-target={'sentence-'+text}>{text}</span>
      return <ActionControl type="button" key={i} data-sentence="true" data-commentary-jump={'sentence-'+text} aria-label={text+' 원문 근거로 이동'}>{text}</ActionControl>
    })
  }
  function rich(value?:RichText, source=false) {
    if (!value?.segments?.length) return linked(value?.text ?? '',source)
    return value.segments.map((seg,i)=>{
      const style=styles[seg.style]
      let content:ReactNode=linked(seg.text,source)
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
          {item.no && <span>{item.no} </span>}<span>{rich(item)}</span></div>)}</div>
        break
      case 'fx_table':
        content=<>{b.rows?.map((row,i)=>!Array.isArray(row) && <div className={css.fx} key={i}><b>{row.key}</b><p>{rich(row)}</p></div>)}
          {b.fx_line && <p>{rich(b.fx_line.formula)} {b.fx_line.arrow} {b.fx_line.answer}</p>}</>
        break
      case 'judge':
        content=b.rows?.map((row,i)=>{
          if(Array.isArray(row))return null
          const choice=commentaryChoice(row.no)
          const forSeat=row.question===undefined ? b.questions.length===1 && b.questions[0]===question.seat : row.question===question.seat
          const pickedWrong=forSeat&&choice!==undefined&&choice===mine&&!row.correct
          return <div className={css.verdict} key={i} data-correct={row.correct || undefined} data-picked={pickedWrong || undefined}>
            {row.no && <b>{row.no}</b>}
            <div>{(row.correct || pickedWrong)&&<span className={css.verdictLabel}>{row.correct?'정답':'시험에서 고른 오답'}</span>}
              {row.en && <p>{rich(row.en)}</p>}
              {row.ko && (row.role==='step' && !row.no ? <h4>{rich(row.ko)}</h4> : <p>{rich(row.ko)}</p>)}
              {row.why && <p>{rich(row.why)}</p>}</div>
          </div>
        })
        break
      case 'solution':
        content=<><h4>{rich(b.head)}</h4>{b.reasons?.map((v,i)=><p key={i}>{rich(v)}</p>)}</>
        break
      case 'answer': {
        const plain = richText(b).trim()
        const duplicate = !showOwnAnswer && b.questions.length===1 && commentaryChoice(plain)===Number(question.answer)
        content=<>{!duplicate&&<><b>{b.title} </b>{rich(b)}</>}{b===firstAnswer&&stats}</>
        break
      }
      default:
        content=<>{b.marker && <b>{linked(b.marker)} </b>}{rich(b,b.role==='passage')}</>
    }
    const target=targets.get(b.id)
    return <div key={b.id} data-block={b.id} data-type={b.type} data-role={b.role} data-page={b.page}
      data-questions={b.questions.join(',')} style={borders(b.box)} data-commentary-target={target} tabIndex={target?-1:undefined}>{content}</div>
  }

  return <CommentaryNavigation destinations={destinations}>
    <section aria-label={'해설 '+question.explanation.unit+'번'} className={css.sheet}>
      {!firstAnswer&&stats}{displayBlocks.map(block)}
    </section>
  </CommentaryNavigation>
}
