import { courseTypeLabel } from '@/lib/course-domain-scores'
import { PackageReview } from './package-review'
import {commentaryIncludesPaper,packageChoiceLabels} from '@/lib/course-commentary'
import { CoursePractice } from './course-practice'
import type { ComponentProps } from 'react'
import type { gradeCourseAttempt } from '@/lib/course-exam'

type Paper = ComponentProps<typeof PackageReview>
type PracticeProps = Omit<Paper,'question'|'part'> & {
  items:Paper['question'][];wrong:ReturnType<typeof gradeCourseAttempt>['wrong']
}
export function packageQuestions({items, wrong, ...styles}:PracticeProps, exam?:{id:string;title:string}) {
  return wrong.map(q => {
    const props = {...styles, question:items[q.number-1]}
    const blocks = props.question.layout
    const grid = blocks.filter(b=>b.t==='choices')
    const markers = blocks.flatMap(b=>b.t==='box' || b.t==='paras' ? b.paras.map(p=>p.html) : []).join('').match(/[①-⑤]/gu)?.join('')
    const choiceMode = grid.length===1 && grid[0].items.length===5 ? 'grid' :
      !grid.length && markers==='①②③④⑤' ? 'markers' : undefined
    return {
      examId:exam?.id, id:exam ? exam.id+'-'+q.number : String(q.number), number:q.number, numberLabel:(exam ? exam.title+' · ' : '')+q.number+'번', typeName:courseTypeLabel(q),
      passage:null, stem:'', choices:['①','②','③','④','⑤'], layout:'markers' as const,
      correct:q.answer, mine:q.selected || null, explanation:null, markers:packageChoiceLabels(props.question.layout),
      commentaryContainsPaper:commentaryIncludesPaper(props.question),
      inlineChoices:!!choiceMode, paper:<PackageReview {...props} part="paper" choiceMode={choiceMode}/>, commentary:<PackageReview {...props} part="commentary" mine={q.selected || null} showOwnAnswer={false}/>,
    }
  })
}

export function PackagePractice({fallback,examId,...props}:PracticeProps & {fallback:string;examId?:string}) {
  return <CoursePractice examId={examId} questions={packageQuestions(props)} fallback={fallback}/>
}
