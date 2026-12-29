import {allowed,finalized,type WeekPolicy} from './week-policy'

type Entry={
  historical?:boolean;attendance:string;homework:string;assignedTasks?:boolean
  mock:{assigned:boolean;score:string|null;retry:{remaining:number[]}|null}[]
  vocab:{state:string;retry:boolean;score:string|null;active?:boolean}[]
}
export function learningProgress(row:Entry,policy:WeekPolicy|null,date:string|null,now:number){
  const started=!!date&&Date.parse(date+'T00:00:00+09:00')<=now
  const closed=finalized(policy,now)
  const first:string[]=[],follow:string[]=[],review:string[]=[],waiting:string[]=[]
  let completed=0
  function missing(kind:'mock'|'vocab',name:string){
    if(!started||policy?.[kind]==='closed'||policy?.[kind]?.includes('T')&&!allowed(policy,kind,true,now))waiting.push(name)
    else if(policy?.[kind]==='ended')review.push(name+' 마감 후 미입력')
    else first.push(name)
  }
  for(const m of row.mock){
    if(!m.assigned||policy?.mock==='off')continue
    if(!m.score)missing('mock','모의고사')
    else if(m.retry?.remaining.length)follow.push('오답 복습')
    else completed++
  }
  for(const v of row.vocab){
    if(policy?.vocab==='off'||v.state==='종료')continue
    if(v.state==='통과')completed++
    else if(v.active===false)review.push('비활성 시험 확인')
    else if(v.state.includes('확인')||v.state==='채점 중')review.push(v.state)
    else if(v.state==='공개 전')waiting.push('단어')
    else if(v.retry)follow.push('단어 재시험')
    else if(v.score)first.push('확인시험')
    else missing('vocab','단어')
  }
  if(row.homework==='완료')completed++
  else if(row.homework==='미완료')follow.push('숙제 보완')
  else if(row.homework==='미제출'||row.homework==='확인 필요')review.push('숙제 '+row.homework)
  else if(row.assignedTasks)(started?first:waiting).push('과제')
  const overdue=(first.length>0&&!!policy?.firstDue&&now>=Date.parse(policy.firstDue))||
    (follow.length>0&&!!policy?.followDue&&now>=Date.parse(policy.followDue))
  const pending=first.length+follow.length
  const state=row.historical?'이전 수강생':row.attendance==='absent'?'결석':closed&&pending?'종료 미완료':
    overdue?'기한 경과':first.length?'미제출':follow.length?'보완 필요':review.length?'확인 중':
    waiting.length?'시작 전':completed?'학습 완료':'배정 없음'
  const actions=[...new Set([...first,...follow,...review])]
  return {state,actions,active:!row.historical&&row.attendance!=='absent',first,follow,review}
}
