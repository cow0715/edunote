import { describe, expect, it } from 'vitest'
import { portalReport, reportDestination } from '@/app/share/[token]/portal-report'
import type { Week } from '@/app/share/[token]/share-types'

function week(n: number): Week {
  return {id:'w'+n, class_id:'class', week_number:n, start_date:'2026-12-0'+n, vocab_total:0, reading_total:0, homework_total:0}
}

const model = {
  weeks:[week(3),week(2),week(1)], latestReport:null,
  periodSummary:{reading:null, vocab:null, homework:null, weekCount:0},
  attendance:[{id:'x', class_id:'other', date:'2026-12-03', status:'absent' as const},
    {id:'y', class_id:'class', date:'2026-12-03', status:'late' as const}],
}
const third = {weekId:'w3', mock:{recordId:'m3', correct:9, total:10, classRate:80},
  vocab:{recordId:'v3', correct:17, total:20, classRate:81}, homework:{correct:4, total:5, classRate:null}}

describe('내 수업과 학부모 리포트', () => {
  it('선택한 기간 안에서 성적이 있는 회차만 순서대로 요약하고 반이 다른 출결을 제외한다', () => {
    const {summary, lesson} = portalReport(model, [
      {...third,weekId:'outside'}, third, {weekId:'w2'}, {weekId:'w1', mock:{correct:7,total:10,classRate:null}},
    ])
    expect(summary.weekCount).toBe(2)
    expect(summary.reading).toMatchObject({mean:80, latest:90, delta:20, classDiff:10})
    expect(summary.reading?.points.map(p=>p.weekId)).toEqual(['w1','w3'])
    expect(summary.vocab?.delta).toBeNull()
    expect(summary.homework?.mean).toBe(80)
    expect(lesson?.attendanceStatus).toBe('late')
    expect(lesson?.facts.map(f=>f.text)).toContain('숙제 4/5 완료 · 1개 남음')
  })
  it('결과 공개 전에는 성적이나 비교값을 생성하지 않고 실제 0점은 보인다', () => {
    const empty = portalReport(model,[{weekId:'w3'}])
    expect(empty.lesson).toBeNull()
    expect(empty.summary.reading).toBeNull()
    const result = portalReport(model,[{weekId:'w3',mock:{correct:0,total:4,classRate:null}},
      {weekId:'w2',mock:{correct:10,total:30,classRate:83}}])
    expect(result.summary.reading).toMatchObject({latest:0, delta:null})
    expect(result.lesson?.facts[0]).toEqual({text:'모의고사 0/4 (0%)',warn:true})
  })
  it('내신과 수능 수업이 함께 있을 때 새 시험의 배정만으로 이전 기간 성적이 사라지지 않는다', () => {
    const reading = {mean:90,latest:100,delta:20,classDiff:null,points:[
      {weekId:'w1',label:'1주차',date:'12/1',rate:80,classAvg:null},
      {weekId:'w3',label:'3주차',date:'12/3',rate:100,classAvg:null},
    ]}
    const source = {...model, periodSummary:{...model.periodSummary,reading}}
    const waiting = portalReport(source,[{weekId:'w3'}])
    expect(waiting.summary.reading?.points.map(p=>p.weekId)).toEqual(['w1'])
    expect(waiting.summary.reading?.mean).toBe(80)
    const mixed = portalReport(source,[third])
    expect(mixed.summary.reading?.mean).toBe(90)
    expect(mixed.prior?.reading?.mean).toBe(80)
  })
  it('기존 성적표와 주차별 원본 기록의 이동 대상을 구분한다', () => {
    expect(portalReport(model).summary).toBe(model.periodSummary)
    expect(reportDestination(undefined,'reading','w1')).toBe('history-w1')
    expect(reportDestination(third,'reading','w3')).toBe('mock-m3')
    expect(reportDestination(third,'vocab','w3')).toBe('vocab-v3')
    expect(reportDestination(third,'homework','w3')).toBe('homework-w3')
  })
})
