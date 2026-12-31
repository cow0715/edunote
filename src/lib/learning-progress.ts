import {allowed,inputMode,recommendedAt,type WeekPolicy} from './week-policy'

type Entry={
  historical?:boolean;attendance:string;homework:string;assignedTasks?:boolean;checklist?:{state:'pending'|'partial'|'review'|'done'}
  mock:{title?:string;assigned:boolean;score:string|null;retry:{remaining:number[]}|null}[]
  vocab:{title?:string;state:string;retry:boolean;score:string|null}[]
}
export function learningProgress(row:Entry,policy:WeekPolicy|null,date:string|null,now:number){
  const started=!!date&&Date.parse(date+'T00:00:00+09:00')<=now
  const first:string[]=[],follow:string[]=[],review:string[]=[],waiting:string[]=[]
  let completed=0
  function missing(kind:'mock'|'vocab',name:string){
    const mode=inputMode(policy,kind,now)
    if(mode==='off')return
    if(!started||mode!=='ended'&&!allowed(policy,kind,true,now))waiting.push(name)
    else first.push(mode==='ended'?name+' · 입력 재개 필요':name)
  }
  for(const m of row.mock){
    if(!m.assigned)continue
    const name=row.mock.length>1&&m.title?m.title:'모의고사'
    if(!m.score)missing('mock',name)
    else if(m.retry?.remaining.length)follow.push(name+' 오답 복습 '+m.retry.remaining.length+'문제')
    else completed++
  }
  for(const v of row.vocab){
    if(v.state==='종료'||v.state==='미배정')continue
    const name=row.vocab.length>1&&v.title?v.title:'단어'
    if(v.state==='통과')completed++
    else if(v.state.includes('확인')||v.state==='채점 중')review.push(name+' '+v.state)
    else if(v.state==='공개 전')waiting.push(name)
    else if(v.retry)follow.push(name+' 재시험')
    else if(v.score)first.push(name+' 확인시험')
    else missing('vocab',name)
  }
  if(row.checklist?.state==='done'||row.homework==='완료')completed++
  else if(row.checklist?.state==='partial'||row.homework==='미완료')follow.push('숙제 보완')
  else if(row.checklist?.state==='review'||row.homework==='확인 필요')review.push('숙제 확인')
  else if(row.checklist?.state==='pending'||row.homework==='미제출'||row.assignedTasks)(started?first:waiting).push(row.checklist?'숙제':row.assignedTasks?'과제':'숙제지')
  const due=recommendedAt(policy)
  const active=!row.historical&&row.attendance!=='absent'
  const overdue=active&&!!due&&first.length+follow.length>0&&now>=Date.parse(due)
  const state=row.historical?'이전 수강생':!active?'결석':first.length?'미제출':follow.length?'보완 필요':
    review.length?'확인 중':waiting.length?'시작 전':completed?'학습 완료':'배정 없음'
  const actions=[...new Set([...first,...follow,...review])]
  return {state,actions,active,first,follow,review,overdue}
}
