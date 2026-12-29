export type WeekPolicy={
  mock:string;vocab:string;parent:string
  firstDue?:string;followDue?:string;lockAt?:string
}
type Gate='mock'|'vocab'|'parent'
export function finalized(policy:WeekPolicy|null|undefined,now=Date.now()){
  return !!policy?.lockAt&&Date.parse(policy.lockAt)<=now
}
export function allowed(policy:WeekPolicy|null,kind:Gate,legacy=true,now=Date.now()){
  if(!policy)return legacy
  if(kind!=='parent'&&finalized(policy,now))return false
  const mode=policy[kind]
  if(mode==='after'&&kind==='parent'){
    const exams=[policy.mock,policy.vocab].filter(v=>v!=='off')
    return exams.length>0&&exams.every(v=>v==='ended'||finalized(policy,now))
  }
  return mode==='open'||(/^\d{4}-/.test(mode)&&Date.parse(mode)<=now)
}
export function dueLabel(policy:WeekPolicy|null|undefined,follow:boolean,now=Date.now()){
  if(finalized(policy,now))return '최종 종료'
  const due=follow?policy?.followDue:policy?.firstDue
  const stamp=(v:string)=>v.slice(5,16).replace('-','/').replace('T',' ')
  return [due&&(Date.parse(due)<=now?'기한 경과 · 지연 제출 가능':(follow?'보완 ':'최초 제출 ')+stamp(due)+'까지'),
    policy?.lockAt&&'최종 종료 '+stamp(policy.lockAt)].filter(Boolean).join(' · ')
}
export function readPolicy(f:FormData,date:string){
  function choice(key:Gate){
    const mode=f.get(key)
    if(mode==='open'||mode==='closed'||(mode==='ended'&&key!=='parent')||(mode==='off'&&key!=='parent')||(mode==='after'&&key==='parent'))return mode
    const time=String(f.get(key+'Time'))
    if(mode==='time'&&/^([01]\d|2[0-3]):[0-5]\d$/.test(time)&&Number.isFinite(Date.parse(date+'T'+time+':00+09:00')))return date+'T'+time+':00+09:00'
    throw new Error('수업일과 예약 시각을 확인해 주세요.')
  }
  const policy:WeekPolicy={mock:choice('mock'),vocab:choice('vocab'),parent:choice('parent')}
  if(policy.parent==='after'&&policy.mock==='off'&&policy.vocab==='off')throw Error('실시할 시험이나 다른 공개 조건을 선택해 주세요.')
  let min=date.slice(0,10)+'T00:00'
  for(const key of ['firstDue','followDue','lockAt'] as const){
    const v=f.get(key)
    if(!v)continue
    if(typeof v!=='string'||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(v)||!Number.isFinite(Date.parse(v+'Z'))||
       new Date(v+'Z').toISOString().slice(0,16)!==v||v<min)
      throw Error('수업일 → 최초 제출 → 보완 → 최종 종료 순서로 입력해 주세요.')
    policy[key]=v+':00+09:00'
    min=v
  }
  const end=policy.firstDue??policy.followDue??policy.lockAt
  if(end&&[policy.mock,policy.vocab].some(v=>v.includes('T')&&Date.parse(v)>=Date.parse(end)))throw Error('시험을 여는 시각은 기한보다 빨라야 해요.')
  return policy
}
