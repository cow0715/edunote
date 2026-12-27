import { expect, it, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import MockExamReportPage from '@/app/mock-exam-reports/[token]/page'
import PublicReportCardPage from '@/app/report-cards/[token]/page'

const {rows}=vi.hoisted(()=>({rows:{} as Record<string,unknown>}))
vi.mock('@/lib/supabase/server',()=>({
  createServiceClient:()=>({
    from(table:string){
      const query={
        select:()=>query,eq:()=>query,is:()=>query,in:()=>query,
        single:async()=>({data:rows[table]}),
        data:rows[table]??[],
      }
      return query
    },
  }),
}))
const params=Promise.resolve({token:'local-fixture'})
const student={name:'가상학생',id:'student',school:null,grade:'고3'}

it('distinguishes a reported zero from an unknown grade and unreported type results',async()=>{
  rows.mock_exam_report={
    published_at:'2026-12-01',
    snapshot_json:{
      exam:{title:'12월 영어',source:'시험',exam_month:12,exam_year:2026},
      student,wrong_answers:[],
      score:{
        raw_score:0,grade:null,listening_correct:0,listening_total:12,reading_total:0,reading_correct:0,
        type_analysis:{'빈칸 추론':{total:5,accuracy:null,score_rate:null}},
      },
    },
  }
  const result=renderToStaticMarkup(await MockExamReportPage({params}))
  expect(result).toContain('>0</b>')
  expect(result).toContain('>0%</b>')
  expect(result).toContain('등급 미집계')
  expect(result).not.toContain('현재 1등급')
  expect(result).not.toContain('유지할 강점')
  expect(result).not.toContain('-%')
})

it('keeps ungraded family reports read-only and omits unavailable comparisons',async()=>{
  rows.report_card={id:'report',student_id:'student',teacher_id:'teacher',period_type:'monthly',
    period_start:'2026-12-01',period_end:'2026-12-31',period_label:'12월',generated_at:'2026-12-01'}
  rows.student=student
  rows.teacher={name:'담당 강사'}
  const result=renderToStaticMarkup(await PublicReportCardPage({params}))
  expect(result).toContain('비교 자료 없음')
  expect(result).toContain('출결 기록 없음')
  expect(result).not.toContain('총 0/0문항')
  expect(result).not.toContain('반 평균 대비')
  expect(result).not.toMatch(/<button|<textarea|<form/)
})
