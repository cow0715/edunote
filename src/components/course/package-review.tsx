import { PaperChoice } from './paper-choice'
import { OrderedCommentary } from './ordered-commentary'
import type { TextStyles } from '@/lib/course-reading-order'
import type { CSSProperties, ReactNode } from 'react'
import { hasContent, type PackageQuestion, type PackageTokens } from '@/lib/course-package'
import styles from './package-review.module.css'

// Treat exported markup as text except for the typesetter's inline formatting vocabulary.
function inline(value:string, markers = false) {
  const pieces = value.split(/(<\/?(?:b|strong|u|em|i)>|<br\s*\/?>|<blank(?: label="\([AB]\)")?\/>)/gi)
  const stack: { tag:string; nodes:ReactNode[] }[] = [{tag:'',nodes:[]}]
  function close() {
    const group = stack.pop()!
    const parent = stack[stack.length-1].nodes
    const key = parent.length
    parent.push(group.tag==='u' ? <u key={key}>{group.nodes}</u> :
      ['i','em'].includes(group.tag) ? <em key={key}>{group.nodes}</em> : <strong key={key}>{group.nodes}</strong>)
  }
  for (const piece of pieces) {
    const tag = piece.toLowerCase()
    const nodes = stack[stack.length-1].nodes
    if (/^<(b|strong|u|em|i)>$/.test(tag)) stack.push({tag:tag.slice(1,-1),nodes:[]})
    else if (tag.startsWith('</') && tag.slice(2,-1) === stack[stack.length-1].tag) close()
    else if (/^<br\s*\/?>$/.test(tag)) nodes.push(<br key={nodes.length}/>)
    else if (/^<blank(?: label="\([ab]\)")?\/>$/.test(tag)) nodes.push(<span key={nodes.length} className={styles.blank} data-labelled={piece.includes('label') || undefined}>{piece.match(/\([AB]\)/i)?.[0]}</span>)
    else if (markers && /[①-⑤]/u.test(piece)) {
      for (const part of piece.split(/([①-⑤])/u)) {
        if (/^[①-⑤]$/u.test(part)) nodes.push(<PaperChoice key={nodes.length} number={'①②③④⑤'.indexOf(part)+1}>{part}</PaperChoice>)
        else nodes.push(...inline(part))
      }
    } else nodes.push(piece.replace(/&(amp|lt|gt|quot|nbsp|#39);/g, (_,entity:string) =>
      ({amp:'&',lt:'<',gt:'>',quot:'"',nbsp:'\u00a0','#39':"'"}[entity] ?? '')))
  }
  while (stack.length>1) close()
  return stack[0].nodes
}

const labels:Record<string,string> = {
  passage:'지문 해석', summary:'요약문 해석', choices:'선지 해석', context:'맥락 잡기',
  intent:'문장의 의도', lead:'도입', chips:'구조', flow:'전개', fx:'f(x)', ko:'해석',
  lines:'분석', judge:'선지 판단', question:'문항', answer:'정답', label:'', reasons:'근거',
}
function reading(value:unknown, field = ""): ReactNode {
  if (!hasContent(value)) return null
  if (typeof value==='string' || typeof value==='number') return <p>{inline(String(value))}</p>
  if (field === 'chips' && Array.isArray(value) && value.every(v=>typeof v==='string')) {
    const chips = value.flatMap(v=>v.split(/\s+(?=[❶-❿⓫-⓴])/u))
    return <div data-list="chips">{chips.map((v,i)=><div key={i}>{inline(v)}</div>)}</div>
  }
  if (Array.isArray(value)) return <div data-list={field}>{value.map((row,i)=><div key={i}>{reading(row)}</div>)}</div>
  const row = value as Record<string,unknown>
  if (typeof row.word==='string' && typeof row.meaning==='string') return <p><b>{inline(row.word)}</b>　{inline(row.meaning)}</p>
  if (typeof row.label==='string' && typeof row.text==='string') return <p><b>{inline(row.label)}</b> {inline(row.text)}</p>
  return Object.entries(row).filter(([,v])=>hasContent(v)).map(([k,v])=><div key={k} data-field={k}>{labels[k] && <b>{labels[k]}</b>}{reading(v,k)}</div>)
}

// Older exports contain the commentary page as text. Use explicit sentence markers
// before its translation heading, without inferring unmarked emphasis from prose.
function annotatedParagraphs(text: string) {
  const lines = text.split(/\r?\n/).map(line => line.trim())
  const boundary = lines.indexOf('해석')
  if (boundary < 0) return []
  return lines.slice(0,boundary).filter(line => /^(?:\([A-D]\)\s*)?[❶-❿⓫-⓴]/u.test(line) && /[a-z]{2}/i.test(line))
}

function markedText(text:string) {
  return text.split(/(\b[xab]\[[^\]\n]+\]|f\(x\)|[❶-❿⓫-⓴])/gu).map((part,i) =>
    /^(?:[xab]\[|f\(x\)|[❶-❿⓫-⓴])/u.test(part)
      ? <strong className={styles.annotation} key={i}>{part}</strong> : part)
}

function judgementNumbers(text:string, rows:unknown[]) {
  const section = text.split(/^선지\s*판단\s*$/m)[1] ?? ''
  const parts = section.split(/^([①②③④⑤])\s*$/m)
  const normalize = (s:string) => s.replace(/[’‘]/g,"'").replace(/\s+/g,' ').trim()
  return rows.map(row => {
    const label = typeof row === 'string' ? row : row && typeof row === 'object' && 'label' in row ? row.label : null
    if (typeof label !== 'string' || !label.trim()) return ''
    for (let i=1; i+1<parts.length; i+=2) {
      if (normalize(parts[i+1]).startsWith(normalize(label))) return parts[i]
    }
    return ''
  })
}

function Commentary({question}:{question:PackageQuestion}) {
  const e = question.explanation
  const annotated = annotatedParagraphs(e.text ?? '')
  const solutions = Array.isArray(e.solution) ? e.solution : []
  const current = solutions.find(s => s && typeof s === 'object' && 'question' in s && Number(s.question)===question.seat)
  const remaining = current ? solutions.filter(s=>s!==current) : solutions
  const eye = e.eye && typeof e.eye === 'object' && !Array.isArray(e.eye) ? e.eye : {}
  const {judge,...analysis} = eye
  const judgements = Array.isArray(judge) ? judge : []
  const numbers = judgementNumbers(e.text ?? '',judgements)
  const correct = '①②③④⑤'[Number(question.answer)-1]
  const structured = [e.translation,e.eye,e.solution,e.vocabulary].some(hasContent)
  return <section className={styles.comment}><h2>해설 {e.unit}번</h2>
    <p className={styles.answer}>{question.seat}번 정답 {correct}</p>
    {current && <section><h3>{question.seat}번 풀이</h3>{reading(current)}</section>}
    {annotated.length>0 && <section><h3>주석 영문 지문</h3><div className={styles.annotated}>{annotated.map((s,i)=><p key={i}>{markedText(s)}</p>)}</div></section>}
    {hasContent(e.translation) && <section><h3>해석</h3>{reading(e.translation)}</section>}
    {hasContent(e.vocabulary) && <section><h3>어휘</h3>{reading(e.vocabulary,'vocabulary')}</section>}
    {hasContent(analysis) && <section><h3>출제자의 시선</h3>{reading(analysis)}</section>}
    {judgements.length>0 && <section><h3>선지 판단</h3>{judgements.map((v,i)=><div key={i} className={styles.judge} data-correct={numbers[i]===correct || undefined}>
      {numbers[i] && <b>{numbers[i]}</b>}<div>{reading(v)}</div></div>)}</section>}
    {hasContent(judge) && !judgements.length && <section><h3>선지 판단</h3>{reading(judge)}</section>}
    {remaining.length>0 && <details><summary>{current?'묶음의 다른 문항 풀이':'풀이'}</summary>{reading(remaining)}</details>}
    {!solutions.length && hasContent(e.solution) && <section><h3>풀이</h3>{reading(e.solution)}</section>}
    {!structured && reading(e.text)}
  </section>
}

export function PackageReview({question,tokens,assets,textStyles,part,choiceMode}:{choiceMode?:'grid'|'markers';part?:"paper"|"commentary";textStyles?:TextStyles;question:PackageQuestion;tokens:PackageTokens;assets:Record<string,string>}) {
  const base = tokens.para?.font_size_pt || 11.5
  const em = (mm:number|undefined|null, fallback:number) => ((mm ?? fallback)*72/25.4/base)+'em'
  const variables = {'--indent':em(tokens.para?.text_indent_mm,3.7),'--blank':em(tokens.blank?.min_width_mm,34),
    '--label-blank':em(tokens.blank_ab?.min_width_mm,24),'--gutter':em(Math.abs(tokens.stem?.text_indent_mm ?? 4),4),
    '--line':tokens.para?.line_height ?? 1.5,'--box':em(tokens.box?.border_mm,0.3)} as CSSProperties
  return <>
    {part!=='commentary' && <article className={styles.question} style={variables} aria-label="문제지">
      {question.layout.map((b,i)=>{
        switch(b.t) {
          case 'stem': return <p key={i} className={styles.stem}><strong>{question.seat}. </strong>{inline(b.html)}</p>
          case 'set_header': return <strong key={i}>{inline(b.html)}</strong>
          case 'note': case 'label': case 'arrow': return <div key={i} className={styles.center}>{inline(b.text)}</div>
          case 'response': case 'other': return <p key={i}>{inline(b.html)}</p>
          case 'box': case 'paras': return <div key={i} data-role={b.role} className={b.t==='box'?styles.box:styles.passage}>{b.paras.map((p,n)=>
            <p key={n} data-kind={p.cls || ''}>{inline(p.html,choiceMode==='markers')}</p>)}</div>
          case 'footnote': return <aside key={i}>{b.lines.map((s,n)=><div key={n}>{inline(s)}</div>)}</aside>
          case 'choices': if (choiceMode==='grid') return <div key={i} className="grid gap-2">
            {b.layout==='summary' && <div className="grid grid-cols-[2em_1fr_1fr]"><span/>{b.head.map((h,n)=><b key={n}>{inline(h)}</b>)}</div>}
            {b.items.map((c,n)=><PaperChoice key={n} number={n+1}><span className={'grid items-baseline gap-1 '+('html' in c?'grid-cols-[1.5em_1fr]':'grid-cols-[1.5em_1fr_1fr]')}>
              <b>{c.no}</b>{'html' in c ? <span>{inline(c.html)}</span> : <><span>{inline(c.a)}</span><span>{inline(c.b)}</span></>}
            </span></PaperChoice>)}
          </div>
          return b.layout==='summary' ? <div key={i} className={styles.summaryTable}><table><thead><tr><th aria-label="선지"/>{b.head.map((h,n)=><th key={n}>{inline(h)}</th>)}<th className={styles.repeated} aria-hidden="true"/>{b.head.map((h,n)=><th className={styles.repeated} aria-hidden="true" key={n}>{inline(h)}</th>)}</tr></thead>
            <tbody>{b.items.map((c,n)=><tr key={n}><th>{c.no}</th><td>{inline(c.a)}</td><td>{inline(c.b)}</td></tr>)}</tbody></table></div> :
            <div key={i} className={styles.choices} style={{'--cols':b.cols} as CSSProperties}>{b.items.map((c,n)=><div key={n}><span>{c.no}</span><span>{inline(c.html)}</span></div>)}</div>
          case 'figure': return <picture key={i}><img src={assets[b.svg]} alt={question.seat+'번 도표'} /></picture>
        }
      })}
    </article>}
    {part!=='paper' && (question.explanation.reading_order?.length ? <OrderedCommentary unit={question.explanation.unit} blocks={question.explanation.reading_order} styles={textStyles ?? {}}/> : <Commentary question={question}/>)}
  </>
}

