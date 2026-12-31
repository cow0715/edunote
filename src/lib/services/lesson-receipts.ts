import 'server-only'
import {sql} from 'drizzle-orm'
import {courseTransaction,rows} from './course-transaction'

export function aggregate(states:string[],fallback:string){
  if(!states.length||!['accepted','failed','delivered','unknown'].includes(fallback))return {qr_notice:fallback,qr_partial:false}
  return {qr_notice:['unknown','accepted','failed'].find(s=>states.includes(s))??'delivered',
    qr_partial:states.includes('failed')&&states.includes('delivered')}
}

export function claimReceipts(teacher:string){
  return courseTransaction({teacher},async ctx=>{
    const due=await rows<{mid:string;fallback:boolean;created_at:Date;now:Date}>(ctx,sql`with due as (
      select attendance_id,revision,recipient from public.attendance_delivery
      where state in ('accepted','unknown') and message_id<>'' and next_check<=now()
      order by next_check limit 50 for update skip locked)
      update public.attendance_delivery d set next_check=now()+interval '15 seconds' from due
      where (d.attendance_id,d.revision,d.recipient)=(due.attendance_id,due.revision,due.recipient)
      returning d.message_id mid,d.fallback_enabled as fallback,d.created_at,now() as now`)
    return due.map(r=>({mid:r.mid,fallback:r.fallback,overdue:r.now.getTime()-r.created_at.getTime()>86400000}))
  })
}

export function applyReceipts(teacher:string,results:{mid:string;state:string}[]){
  return courseTransaction({teacher},async ctx=>{
    const batch=await rows<{id:string;revision:number;mid:string;state:string}>(ctx,sql`
      select d.attendance_id id,d.revision,x.mid,x.state from public.attendance_delivery d
      join jsonb_to_recordset(${JSON.stringify(results)}::jsonb) x(mid text,state text) on x.mid=d.message_id
      where d.message_id<>'' and x.state in ('delivered','failed','unknown') order by d.attendance_id,x.mid`)
    for(const item of batch){
      const [a]=await rows<{qr_revision:number;qr_notice:string}>(ctx,sql`select qr_revision,qr_notice from public.attendance where id=${item.id} for update`)
      const saved=await ctx.tx.execute(sql`update public.attendance_delivery set state=${item.state},next_check=null
        where attendance_id=${item.id} and revision=${item.revision} and message_id=${item.mid}
        and state in ('accepted','unknown') and next_check is not null returning attendance_id`)
      if(!saved.rows.length||a?.qr_revision!==item.revision||!['accepted','unknown','failed'].includes(a.qr_notice))continue
      const deliveries=await rows<{state:string}>(ctx,sql`select state from public.attendance_delivery where attendance_id=${item.id} and revision=${item.revision}`)
      const summary=aggregate(deliveries.map(r=>r.state),a.qr_notice)
      await ctx.tx.execute(sql`update public.attendance set qr_notice=${summary.qr_notice},qr_partial=${summary.qr_partial} where id=${item.id}`)
    }
  })
}

// Receipt settlement and the dispatcher's final write must lock the same row.
// Never overwrite a newer correction or lose a receipt that arrived during delivery.
export function finishAttendance(classId:string,id:string,revision:number,outcome:string){
  return courseTransaction({classId},async ctx=>{
    const match=sql`id=${id} and class_id=${classId} and qr_revision=${revision} and qr_notice='sending'`
    if(!(await rows(ctx,sql`select id from public.attendance where ${match} for update`)).length)return
    const deliveries=await rows<{state:string}>(ctx,sql`select state from public.attendance_delivery where attendance_id=${id} and revision=${revision}`)
    const summary=aggregate(deliveries.map(r=>r.state),outcome)
    await ctx.tx.execute(sql`update public.attendance set qr_notice=${summary.qr_notice},qr_partial=${summary.qr_partial} where ${match}`)
  })
}
