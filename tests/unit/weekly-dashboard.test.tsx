import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { WeeklyCard, mockWorkRow, type WorkRow } from '@/components/course/course-weekly-card'

const week = {id:'w',week_number:2,class_id:'class',start_date:'2026-12-21'}
function home(rows:WorkRow[], parent=false, absent=false) {
  return renderToStaticMarkup(<WeeklyCard thisWeek={rows} past={[]} started={[week]}
    own={!parent} studentHome={!parent} guardianHome={parent} all={false}
    overview={{attendance:absent?[{class_id:'class',date:week.start_date,status:'absent'}]:[]}}/>)
}
const mock = (own:boolean,attempted:boolean,visible=true)=>mockWorkRow({
  exam:{id:'m',title:'독해 모의고사'}, weekId:'w', attempted, own, studentHome:own, overview:true,
  grade:attempted && visible?{score:0,total:10,wrong:[1]}:null,left:attempted && visible?1:0,
  href:'#review',roundCount:0,
})
describe('역할별 홈',()=>{
  it('전 주차 채점 대기와 복습을 신규 응시 건수에서 제외한다',()=>{
    const waiting:WorkRow={id:'v',week:'w',status:'review',pending:false,name:'단어시험',body:'조교 확인 중'}
    const html=renderToStaticMarkup(<WeeklyCard thisWeek={[waiting]} past={[mock(true,true)]} started={[week]}
      own all studentHome={false} guardianHome={false}/>)
    expect(html).toContain('남은 시험 0건')
    expect(html).toContain('오답 복습 · 1문제')
    expect(html).toContain('채점 확인 중 · 1건')
    expect(html.match(/href="#review"/g)).toHaveLength(1)
  })
  it('같은 날 수업은 반별로 출결을 구분하고 결석 처리한 등원 시각은 숨긴다',()=>{
    const html=renderToStaticMarkup(<WeeklyCard thisWeek={[]} past={[]}
      started={[week,{...week,id:'other',class_id:'other',week_number:3}]}
      own studentHome guardianHome={false} all={false}
      homeDate={week.start_date} today={week.start_date}
      overview={{attendance:[
        {class_id:'other',date:week.start_date,status:'absent',scanned_at:'2026-12-21T03:00:00Z'},
        {class_id:'class',date:week.start_date,status:'late',scanned_at:'2026-12-21T04:00:00Z'},
      ]}}/>)
    expect(html).toMatch(/오늘 수업 · 2주차.*지각.*등원 13:00.*오늘 수업 · 3주차.*결석/)
    expect(html).not.toContain('12:00')
  })
  it('완료된 결과는 접고 남은 복습 동작만 한 번 표시한다',()=>{
    const html=home([mock(true,true)])
    expect(html).toContain('오답 복습이 남았어요')
    expect(html).toMatch(/남은 오답 1문제 다시 풀기.*<details.*제출 내역.*0 \/ 10점/)
    expect(html.match(/href="#review"/g)).toHaveLength(1)
    expect(html).not.toContain('<details open')
  })
  it('확인 대기 중인 미제출은 완료로 세지 않는다',()=>{
    const html=home([{id:'h',week:'w',status:'review',pending:false,name:'과제',body:'제출 확인 필요'}])
    expect(html).toContain('결과 확인 대기 중')
    expect(html).toContain('0 / 1 완료')
    expect(html).not.toContain('data-next-task')
  })
  it('미응시 시험을 숙제와 완료 내역보다 앞에 둔다',()=>{
    const html=home([{id:'h',week:'w',status:'homework',pending:true,name:'숙제',body:'남은 범위'},mock(true,false)])
    expect(html).toMatch(/남은 할 일 2개.*모의고사 답안 입력.*남은 범위/)
    expect(html).not.toContain('완료 내역')
    expect(html).toContain('data-next-task="true"')
  })
  it('대기 중인 과제를 완료로 오인하지 않는다',()=>{
    const row:WorkRow={id:'v',week:'w',status:'review',pending:false,name:'단어시험',body:'조교 확인 중'}
    expect(home([row])).toContain('결과 확인 대기 중')
    expect(home([row],true)).not.toContain('1 / 1 완료')
  })
  it('학부모에게 결석을 우선 알리고 공개 전 점수와 학생 동작은 노출하지 않는다',()=>{
    const html=home([mock(false,true,false)],true,true)
    expect(html).toContain('이번 주 수업에 결석했어요.')
    expect(html).toContain('공개 대기')
    expect(html).not.toMatch(/href=|<form|10점|다시 풀기/)
    expect(home([mock(false,true)],true)).toContain('0 / 10점')
    expect(home([mock(false,true)],true)).toContain('오답 복습이 남았어요')
  })
})
