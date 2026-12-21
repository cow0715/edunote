import type {Rule} from './notice-center'

export type RetryKind='mock'|'vocab'
export type RetryOverride={deadline?:string;range?:string}
export function retryDeadline(date:string,rule:Pick<Rule,'retryDays'|'retryTime'>){
  const day=new Date(date.slice(0,10)+'T00:00:00Z')
  day.setUTCDate(day.getUTCDate()+(rule.retryDays??3))
  return day.toISOString().slice(0,10)+'T'+(rule.retryTime??'21:00')
}

export function retryValues(name:string,wrong:number,title:string,week:number,deadline:string,range?:string){
  const date=new Date(deadline+'+09:00')
  const due=new Intl.DateTimeFormat('ko-KR',{timeZone:'Asia/Seoul',month:'long',day:'numeric',hour:'numeric',minute:'2-digit',hour12:true}).format(date)
  return {학생명:name,오답수:String(wrong),시험명:title,주차:String(week),단어범위:range?.trim()||title,마감:due}
}
