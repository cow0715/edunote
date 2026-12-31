import {roundStatus,type QuizRound,type SelfMark} from './course-vocab-quiz'
import {retryDeadline} from './retry-settings'
import type {Rule} from './notice-center'

export function pendingRetry(rounds:QuizRound[],marks:SelfMark[]){
  return rounds.length?roundStatus(rounds[rounds.length-1],rounds.length-1)==='retry':marks.some(item=>item.missed)
}
export function reminderDeadline(date:string,rule:Pick<Rule,'retryDays'|'retryTime'>,override:string|undefined,now:Date,hour=18,days=1){
  const due=override||retryDeadline(date,rule)
  const local=new Date(now.getTime()+9*3600000)
  const tomorrow=new Date(local.getTime()+days*86400000).toISOString().slice(0,10)
  return local.getUTCHours()===hour&&due.slice(0,10)===tomorrow?due:undefined
}
export function templateFields(content:string,values:Record<string,string>){
  const fields:Record<string,string>={}
  for(const [token,key] of content.matchAll(/#\{([^}]+)\}/g)){
    if(!Object.hasOwn(values,key)||!values[key])return
    fields[token]=values[key]
  }
  return fields
}
