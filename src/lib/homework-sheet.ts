export type Sheet = {
  submitted:boolean
  completed:string[]
  remaining:string[]
  revision:number
  checks:number
  course_homework_notice?:{stage:number;revision:number;items:string[]}[]
}

export const stages=['최초 확인','재확인','재재확인']
export const missingPaper='숙제지 미제출'
export const dayLabel=(i:number)=>'Day '+(i+1)+' · '+(5*i+1)+'~'+(5*i+5)+'번'

export function summary(sheet:Sheet) {
  const done=sheet.completed.length
  const total=done+sheet.remaining.length
  const complete=sheet.submitted && total>0 && !sheet.remaining.length
  // Preserve the stage on historical no-show records.
  const stage=sheet.submitted?sheet.checks:Math.min(sheet.revision,2)
  const status=!sheet.submitted?'미제출':!total?'확인 필요':complete?'완료':'미완료'
  const notices=[...(sheet.course_homework_notice??[])].sort((a,b)=>a.revision-b.revision)
  const previous=new Set(notices.flatMap(n=>n.items))
  const madeUp=sheet.completed.filter(item=>previous.has(item))
  return {stage,done,total,complete,status,madeUp,notices}
}

export function validateSheet(form:FormData,previous:Sheet|null) {
  const yes=form.get('submitted')==='yes'
  const revision=Number(form.get('revision'))
  if (revision!==(previous?.revision??-1)) throw new Error('다른 기록이 저장됐어요. 새로고침 후 확인해 주세요.')
  const ticks=form.getAll('completed').map(String)
  const days=Array.from({length:5},(_,i)=>form.getAll('dayStatus'+i))
  const checklist=days.some(row=>row.length)
  if(previous&&!previous.submitted&&(!yes||previous.remaining.length||previous.completed.length)) throw new Error('미제출 기록을 다시 확인해 주세요.')
  if(form.getAll('remaining').length || form.getAll('submitted').length!==1) throw new Error('제출 여부와 숙제 항목을 확인해 주세요.')
  if(!yes) {
    if(previous?.submitted||ticks.length||checklist) throw new Error('이미 제출한 숙제는 미제출로 바꿀 수 없어요.')

  } else if(!previous?.submitted) {
    if(ticks.length||days.some(row=>row.length!==1||!['완료','미완료'].includes(String(row[0]))))
      throw new Error('1~5일차를 모두 확인해 주세요.')
  } else if(checklist||!previous.remaining.length||ticks.some(item=>!previous.remaining.includes(item))||
      (previous.checks>=2&&!ticks.length)) {
    throw new Error('이번에 보완한 항목을 확인해 주세요.')
  }
}
