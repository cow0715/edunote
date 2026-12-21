export type Mode = 'written' | 'choice'
export type Question = { prompt:string; options:string[]; source:string }
export type Item = Question & {
  id:string; word:string; answer:string; why:string; issue:string; original:string
  retryWord:string; retryMeaning:string
}
export type Attempt = {
  revision:number; answers:string[]; status:'draft'|'submitted'|'grading'|'failed'|'graded'
  verdicts:boolean[]|null; updated_at:string
}
export type Paper = {test_id:string;mode:Mode;revision:string;items:Item[];published_at:string|null;grading_rules:string|null}
export const normalize=(v:string)=>v.normalize('NFC').trim().replace(/\s+/g,' ').toLowerCase()
export function family(word:string) {
  const w=normalize(word)
  if(!/^[a-z]{5,}$/.test(w))return w
  const root=w.replace(/(?:ization|isation|ation|ition|ence|ance|ment|ness|ity|able|ible|ing|edly|ed|ly|es|s|e)$/,'')
  return root.length>=4?root:w
}
export function conflicts(items:Pick<Item,'word'>[]){
  const groups=new Map<string,number[]>()
  items.forEach((q,i)=>{
    const key=family(q.word)
    groups.set(key,[...(groups.get(key)??[]),i+1])
  })
  return [...groups.values()].filter(g=>g.length>1)
}
export function problem(q:Item,mode:Mode){
  if(!q.answer.trim()||!q.word.trim()||!q.prompt.trim())return '문제와 정답을 확인하세요.'
  const size=q.source==='example_choice'?2:mode==='choice'?5:0
  if(q.options.length!==size)return '보기 수를 확인하세요.'
  if(size){
    const keys=q.options.map(normalize)
    if(keys.some(k=>!k)||new Set(keys).size!==size)return '빈 보기 또는 중복 보기가 있어요.'
    if(!q.options.includes(q.answer))return '보기에서 정답을 지정하세요.'
  }
  return q.issue
}
export function instant(q:Item,value:string){
  const v=normalize(value)
  if(!v)return false
  if(q.options.length)return q.options[Number(value)-1]===q.answer
  if(q.source==='example')return v===normalize(q.answer)
  if(/[가-힣]/.test(v)&&v===normalize(q.answer))return true
  return null
}
export function displayed(q:Question,value:string){
  return q.options.length?q.options[Number(value)-1]??'':value
}
export function answerList(items:Question[],raw:unknown):raw is string[]{
  return Array.isArray(raw)&&raw.length===items.length&&items.every((q,i)=>{
    const v=raw[i]
    return typeof v==='string'&&v.length<=120&&(!q.options.length||v===''||q.options.some((_,j)=>String(j+1)===v))
  })
}
