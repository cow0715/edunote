import {kinds,type Kind} from './notice-center'

const uuid=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i
export function readNotice(value:unknown){
  if(typeof value!=='string')return
  const [kind,target,...rest]=value.split('~')
  if(!kinds.includes(kind as Kind)||rest.length||target!==undefined&&!uuid.test(target))return
  return {kind:kind as Kind,target,value}
}
export function withNotice(path:string,value:unknown){
  const notice=readNotice(value)
  return notice?path+(path.includes('?')?'&':'?')+'notice='+notice.value:path
}
export function noticePath(kind:Kind,target?:string,share?:string){
  if(share!==undefined&&!uuid.test(share))throw Error('잘못된 리포트 주소')
  const value=kind+(target?'~'+target:'')
  if(!readNotice(value))throw Error('잘못된 알림')
  return withNotice(share?'/share/'+share:'/course',value)
}
export function noticeTab(value:unknown,parent:boolean){
  switch(readNotice(value)?.kind){
    case 'absent':return 'attendance'
    case 'homework':case 'check':case 'again':case 'makeup':return parent?'score':'lessons'
    case 'answer':return parent?'home':'lessons'
    case 'mock':case 'vocab':case 'overdue':return 'score'
    default:return 'home'
  }
}
