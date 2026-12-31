export type WeekPolicy = {
  mock:string; vocab:string; parent:string
  recommendedAt?:string
  // Read-only fields from earlier weekly policies.
  firstDue?:string; followDue?:string; lockAt?:string
}
type Gate='mock'|'vocab'|'parent'

export function recommendedAt(policy?:WeekPolicy|null) {
  return policy?.recommendedAt ?? policy?.firstDue ?? policy?.followDue
}

// Never turn a previously locked exam back on when editing another setting.
export function inputMode(policy:WeekPolicy|null,kind:'mock'|'vocab',now:number) {
  const mode=policy?.[kind]??(policy?'closed':'open')
  return policy?.lockAt && Date.parse(policy.lockAt)<=now && mode!=='off' ? 'ended' : mode
}

export function allowed(policy:WeekPolicy|null,kind:Gate,legacy=true,now=Date.now()){
  if(!policy)return legacy
  const mode=kind==='parent'?policy.parent:inputMode(policy,kind,now)
  // An old conditional release is no longer authorization to disclose scores.
  return mode==='open'||(/^\d{4}-/.test(mode)&&Date.parse(mode)<=now)
}

export function dueLabel(policy:WeekPolicy|null|undefined,now=Date.now()){
  const due=recommendedAt(policy)
  if(!due)return ''
  return Date.parse(due)<=now?'권장 기한 경과 · 제출 가능':'제출 권장 '+due.slice(5,16).replace('-','/').replace('T',' ')
}

export function readPolicy(f:FormData,date:string){
  function choice(key:Gate){
    const mode=f.get(key)
    if(mode==='open'||mode==='closed'||(key!=='parent'&&(mode==='ended'||mode==='off')))return mode
    const time=String(f.get(key+'Time'))
    if(mode==='time'&&/^([01]\d|2[0-3]):[0-5]\d$/.test(time)&&Number.isFinite(Date.parse(date+'T'+time+':00+09:00')))return date+'T'+time+':00+09:00'
    throw new Error('수업일과 예약 시각을 확인해 주세요.')
  }
  if(['firstDue','followDue','lockAt'].some(key=>f.has(key)))throw Error('설정 화면을 다시 열어 주세요.')
  const policy:WeekPolicy={mock:choice('mock'),vocab:choice('vocab'),parent:choice('parent')}
  const v=f.get('recommendedAt')
  if(v){
    if(typeof v!=='string'||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(v)||!Number.isFinite(Date.parse(v+'Z'))||
       new Date(v+'Z').toISOString().slice(0,16)!==v||v<date.slice(0,10)+'T00:00')
      throw Error('수업일 이후의 권장 기한을 입력해 주세요.')
    policy.recommendedAt=v+':00+09:00'
  }
  return policy
}
