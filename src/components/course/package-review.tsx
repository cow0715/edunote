import { ActionControl } from '@/components/ui/interaction'
import { PaperChoice } from './paper-choice'
import { OrderedCommentary } from './ordered-commentary'
import { CommentaryNavigation, type CommentaryDestination } from './commentary-navigation'
import { CommentaryStats } from './commentary-answer'
import { commentaryChoice, commentaryIncludesPaper, commentaryPieces, factualCommentary } from '@/lib/course-commentary'
import type { TextStyles } from '@/lib/course-reading-order'
import type { CSSProperties, ReactNode } from 'react'
import { hasContent, type PackageQuestion, type PackageTokens } from '@/lib/course-package'
import styles from './package-review.module.css'

// Treat exported markup as text except for the typesetter's inline formatting vocabulary.
function inline(value:string, markers = false, sourceMarkers?:ReadonlySet<string>) {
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
    } else {
      const decoded=piece.replace(/&(amp|lt|gt|quot|nbsp|#39);/g, (_,entity:string) =>
        ({amp:'&',lt:'<',gt:'>',quot:'"',nbsp:'\u00a0','#39':"'"}[entity] ?? ''))
      for(const part of commentaryPieces(decoded)){
        nodes.push(part.marker&&sourceMarkers?.has(part.text)
          ? <ActionControl type="button" key={nodes.length} data-sentence="legacy" data-commentary-jump={'sentence-'+part.text}
              aria-label={part.text+' 원문 근거로 이동'}>{part.text}</ActionControl>
          : part.text)
      }
    }
  }
  while (stack.length>1) close()
  return stack[0].nodes
}

const labels:Record<string,string> = {
  passage:'지문 해석', summary:'요약문 해석', choices:'선지 해석', context:'새로운 세계, 맥락 잡기',
  intent:'문장의 의도', lead:'도입', chips:'구조', flow:'전개', fx:'f(x) = ax + b', ko:'해석',
  lines:'분석', judge:'선지 판단', question:'문항', answer:'정답', label:'', reasons:'근거',
}
function reading(value:unknown, field = "", refs?: ReadonlySet<string>): ReactNode {
  if (!hasContent(value)) return null
  if (typeof value==='string' || typeof value==='number') return <p>{inline(String(value),false,refs)}</p>
  if (field === 'chips' && Array.isArray(value) && value.every(v=>typeof v==='string')) {
    const chips = value.flatMap(v=>v.split(/\s+(?=[❶-❿⓫-⓴㉑-㉟㊱-㊿])/u))
    return <div data-list="chips">{chips.map((v,i)=><div key={i}>{inline(v,false,refs)}</div>)}</div>
  }
  if (Array.isArray(value)) return <div data-list={field}>{value.map((row,i)=><div key={i}>{reading(row,"",refs)}</div>)}</div>
  const row = value as Record<string,unknown>
  if (typeof row.word==='string' && typeof row.meaning==='string') return <p><b>{inline(row.word)}</b>　{inline(row.meaning,false,refs)}</p>
  if (typeof row.label==='string' && typeof row.text==='string') return <p><b>{inline(row.label)}</b> {inline(row.text,false,refs)}</p>
  return Object.entries(row).filter(([,v])=>hasContent(v)).map(([k,v])=><div key={k} data-field={k}>{labels[k] && <b>{labels[k]}</b>}{reading(v,k,refs)}</div>)
}

// Older exports contain the commentary page as text. Use explicit sentence markers
// before its translation heading, without inferring unmarked emphasis from prose.
function annotatedParagraphs(text: string) {
  const lines = text.split(/\r?\n/).map(line => line.trim())
  const boundary = lines.indexOf('해석')
  if (boundary < 0) return []
  return lines.slice(0,boundary).filter(line => /^(?:\([A-D]\)\s*)?[❶-❿⓫-⓴㉑-㉟㊱-㊿]/u.test(line) && /[a-z]{2}/i.test(line))
}

function markedText(text:string, refs: ReadonlySet<string>) {
  return text.split(/(\b[xab]\[[^\]\n]+\]|f\(x\)|[❶-❿⓫-⓴㉑-㉟㊱-㊿])/gu).map((part,i) =>
    /^(?:[xab]\[|f\(x\)|[❶-❿⓫-⓴㉑-㉟㊱-㊿])/u.test(part)
      ? <strong className={styles.annotation} key={i} tabIndex={refs.has(part)?-1:undefined} data-commentary-target={refs.has(part)?'sentence-'+part:undefined}>{part}</strong> : part)
}

function judgementNumbers(text:string, rows:unknown[]) {
  const section = text.split(/^선지\s*판단\s*$/m)[1] ?? ''
  const parts = section.split(/^([①②③④⑤])\s*$/m)
  const normalize = (s:string) => s.replace(/[’‘]/g,"'").replace(/\s+/g,' ').trim()
  return rows.map(row => {
    if (row && typeof row==='object' && 'no' in row && typeof row.no==='string' && commentaryChoice(row.no))return row.no
    const label = typeof row === 'string' ? row : row && typeof row === 'object' && 'label' in row ? row.label : null
    if (typeof label !== 'string' || !label.trim()) return ''
    for (let i=1; i+1<parts.length; i+=2) {
      if (normalize(parts[i+1]).startsWith(normalize(label))) return parts[i]
    }
    return ''
  })
}

function Commentary({question,mine,showOwnAnswer}:{question:PackageQuestion;mine?:number|null;showOwnAnswer:boolean}) {
  const e = question.explanation
  const structured = [e.translation,e.eye,e.solution,e.vocabulary].some(hasContent)
  const annotated = structured ? annotatedParagraphs(e.text ?? '') : []
  const allMarkers=annotated.flatMap(s=>commentaryPieces(s).filter(p=>p.marker).map(p=>p.text))
  const refs=new Set(allMarkers.filter((marker,i)=>allMarkers.indexOf(marker)===i&&allMarkers.lastIndexOf(marker)===i))
  const solutions = Array.isArray(e.solution) ? e.solution : []
  const own = solutions.find(s => s && typeof s === 'object' && 'question' in s && Number(s.question)===question.seat)
  const remaining = own ? solutions.filter(s=>s!==own) : solutions
  const eye = e.eye && typeof e.eye === 'object' && !Array.isArray(e.eye) ? e.eye : {}
  const {judge,context,intent,fx,...rest} = eye
  const analysis = factualCommentary(question.question_type) ? rest : {context,intent,fx,...rest}
  const judgements = Array.isArray(judge) ? judge : []
  const markers = judgementNumbers(e.text ?? '',judgements)
  const destinations:CommentaryDestination[]=[]
  if(annotated.length)destinations.push({key:'passage',label:'원문'})
  if(hasContent(e.translation))destinations.push({key:'translation',label:'해석'})
  if(hasContent(e.vocabulary))destinations.push({key:'vocabulary',label:'어휘'})
  if(hasContent(judge))destinations.push({key:'judgement',label:'선지 판단'})
  if(own)destinations.push({key:'own',label:question.seat+'번 풀이'})
  const correct='①②③④⑤'[Number(question.answer)-1]
  const authoredStats = structured && e.text?.split(/\r?\n/).find(line=>/^\s*(?:\d+번\s*)?(?:정답률|선택률)\s*[:：]?\s*\d/u.test(line))

  return <CommentaryNavigation destinations={destinations}>
    <section className={styles.comment}><h2>해설 {e.unit}번</h2>
      {showOwnAnswer&&<p className={styles.answer}>{question.seat}번 정답 {correct}</p>}
      {authoredStats && <p className="text-sm tabular-nums">{authoredStats}</p>}
      <CommentaryStats question={question} hideCorrect={!!authoredStats&&authoredStats.includes('정답률')}
        hideChoices={!!authoredStats&&authoredStats.includes('선택률')}/>
      {own && <section tabIndex={-1} data-commentary-target="own"><h3>{question.seat}번 풀이</h3>{reading(own,'',refs)}</section>}
      {annotated.length>0 && <section tabIndex={-1} data-commentary-target="passage"><h3>주석 영문 지문</h3><div className={styles.annotated}>
        {annotated.map((s,i)=><p key={i}>{markedText(s,refs)}</p>)}</div></section>}
      {hasContent(e.translation) && <section tabIndex={-1} data-commentary-target="translation"><h3>해석</h3>{reading(e.translation,'',refs)}</section>}
      {hasContent(e.vocabulary) && <section tabIndex={-1} data-commentary-target="vocabulary"><h3>어휘</h3>{reading(e.vocabulary,'vocabulary',refs)}</section>}
      {hasContent(analysis) && <section><h3>출제자의 시선</h3>{reading(analysis,'',refs)}</section>}
      {hasContent(judge) && <section tabIndex={-1} data-commentary-target="judgement"><h3>선지 판단</h3>
        {judgements.length ? judgements.map((v,i)=>{
          const choice=commentaryChoice(markers[i])
          const isCorrect=choice===Number(question.answer)
          const pickedWrong=choice!==undefined&&choice===mine&&!isCorrect
          return <div key={i} className={styles.judge} data-correct={isCorrect || undefined} data-picked={pickedWrong || undefined}>
            {markers[i] && <b>{markers[i]}</b>}
            <div>{(isCorrect||pickedWrong)&&<small>{isCorrect?'정답':'시험에서 고른 오답'}</small>}{reading(v,'',refs)}</div>
          </div>
        }) : reading(judge,'',refs)}
      </section>}
      {remaining.length>0 && <details><summary>{own?'묶음의 다른 문항 풀이':'풀이'}</summary>{reading(remaining,'',refs)}</details>}
      {!solutions.length && hasContent(e.solution) && <section><h3>풀이</h3>{reading(e.solution,'',refs)}</section>}
      {!structured && reading(e.text)}
    </section>
  </CommentaryNavigation>
}

export function PackageReview({question,tokens,assets,textStyles,part,choiceMode,mine,showOwnAnswer=true}:{mine?:number|null;showOwnAnswer?:boolean;choiceMode?:'grid'|'markers';part?:"paper"|"commentary";textStyles?:TextStyles;question:PackageQuestion;tokens:PackageTokens;assets:Record<string,string>}) {
  const base = tokens.para?.font_size_pt || 11.5
  const em = (mm:number|undefined|null, fallback:number) => ((mm ?? fallback)*72/25.4/base)+'em'
  const variables = {'--indent':em(tokens.para?.text_indent_mm,3.7),'--blank':em(tokens.blank?.min_width_mm,34),
    '--label-blank':em(tokens.blank_ab?.min_width_mm,24),'--gutter':em(Math.abs(tokens.stem?.text_indent_mm ?? 4),4),
    '--line':tokens.para?.line_height ?? 1.5,'--box':em(tokens.box?.border_mm,0.3)} as CSSProperties
  return <>
    {part!=='commentary' && (part==='paper'||!commentaryIncludesPaper(question)) && <article className={styles.question} style={variables} aria-label="문제지">
      {question.layout.map((b,i)=>{
        switch(b.t) {
          case 'stem': return <p key={i} className={styles.stem}><strong>{question.seat}.</strong><span>{inline(b.html)}</span></p>
          case 'set_header': return <strong key={i}>{inline(b.html)}</strong>
          case 'note': case 'label': case 'arrow': return <div key={i} className={styles.center}>{inline(b.text)}</div>
          case 'response': case 'other': return <p key={i}>{inline(b.html)}</p>
          case 'box': case 'paras': return <div key={i} data-role={b.role} className={b.t==='box'?styles.box:styles.passage}>{b.paras.map((p,n)=>
            <p key={n} data-kind={p.cls || ''}>{inline(p.html,choiceMode==='markers')}</p>)}</div>
          case 'footnote': return <aside key={i}>{b.lines.map((s,n)=><div key={n}>{inline(s)}</div>)}</aside>
          case 'choices': if (choiceMode==='grid') return <div key={i} className={styles.answers} data-layout={b.layout}>
            {b.layout==='summary' && <div className={styles.answerRow}><span/>{b.head.map((h,n)=><b key={n}>{inline(h)}</b>)}</div>}
            {b.items.map((c,n)=><PaperChoice key={n} number={n+1}><span className={styles.answerRow}>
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
    {part!=='paper' && (question.explanation.reading_order?.length ? <OrderedCommentary question={question} blocks={question.explanation.reading_order} styles={textStyles ?? {}} mine={mine} showOwnAnswer={showOwnAnswer}/> : <Commentary question={question} mine={mine} showOwnAnswer={showOwnAnswer}/>)}
  </>
}

