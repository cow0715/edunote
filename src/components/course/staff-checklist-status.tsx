import { checklistStatus } from './checklist-status'

export function StaffChecklistStatus({count,receipt}:{
  count:number;receipt?:Parameters<typeof checklistStatus>[1]
}) {
  const {label,state}=checklistStatus(count,receipt)
  return <span className={state==='done'?'text-primary':'text-muted-foreground'}>{label}</span>
}
