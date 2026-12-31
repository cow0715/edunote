export function reviseHomework(tasks:string[], sheet:{completed:string[];remaining:string[];revision:number},
  values:FormDataEntryValue[], staff:boolean,recheck=false) {
  const previous=[...sheet.completed,...sheet.remaining]
  if(!tasks.length || previous.length!==tasks.length || new Set(previous).size!==tasks.length ||
    tasks.some(item=>!previous.includes(item)) || values.some(item=>typeof item!=='string'||!tasks.includes(item)))
    throw new Error('과제 항목을 다시 확인해 주세요.')
  const done=new Set([...(staff?[]:sheet.completed),...values])
  const completed=tasks.filter(item=>done.has(item))
  if(!(staff&&recheck&&sheet.remaining.length)&&completed.length===sheet.completed.length && completed.every(item=>sheet.completed.includes(item)))
    throw new Error(staff?'변경할 항목을 선택해 주세요.':'추가로 완료한 항목을 체크해 주세요.')
  return {completed,remaining:tasks.filter(item=>!done.has(item)),revision:sheet.revision+1}
}
