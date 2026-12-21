export type WeekPolicy={mock:string;vocab:string;parent:string}
export function allowed(policy:WeekPolicy|null,kind:keyof WeekPolicy,legacy=true,now=Date.now()){
  if(!policy)return legacy
  const mode=policy[kind]
  if(mode==='after'&&kind==='parent')return policy.mock==='ended'&&policy.vocab==='ended'
  return mode==='open'||(/^\d{4}-/.test(mode)&&Date.parse(mode)<=now)
}
export function readPolicy(f:FormData,date:string){
  function choice(key:keyof WeekPolicy){
    const mode=f.get(key)
    if(mode==='open'||mode==='closed'||(mode==='ended'&&key!=='parent')||(mode==='after'&&key==='parent'))return mode
    const time=String(f.get(key+'Time'))
    if(mode==='time'&&/^\d{2}:\d{2}$/.test(time)&&Number.isFinite(Date.parse(date+'T'+time+':00+09:00')))return date+'T'+time+':00+09:00'
    throw new Error('수업일과 예약 시각을 확인해 주세요.')
  }
  return {mock:choice('mock'),vocab:choice('vocab'),parent:choice('parent')}
}
