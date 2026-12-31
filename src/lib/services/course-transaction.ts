import 'server-only'
import {sql,type SQL} from 'drizzle-orm'
import {withTeacherTransaction,type TeacherTransaction} from '@/lib/db/transaction'
import {SaveError} from '@/lib/db/errors'
import {createServiceClient} from '@/lib/supabase/service'

export async function rows<T>(context:TeacherTransaction,query:SQL){
  const result=await context.tx.execute(query)
  // Drizzle node-postgres leaves timestamptz as strings. PGlite returns Dates.
  for(const field of result.fields??[]){
    if(field.dataTypeID!==1184)continue
    for(const row of result.rows){
      const value=row[field.name]
      if(typeof value==='string')row[field.name]=new Date(value)
    }
  }
  return result.rows as T[]
}

// Only call after authorizing the session or verifying an internal event. The owner
// identity is obtained server-side, then checked again against the scoped role.
export async function courseTransaction<T>(scope:{classId:string}|{student:string}|{teacher:string},work:(ctx:TeacherTransaction)=>Promise<T>){
  const db=createServiceClient()
  const owner='teacher' in scope?scope.teacher:(await db.from('classId' in scope?'class':'student')
    .select('teacher_id').eq('id','classId' in scope?scope.classId:scope.student).single()).data?.teacher_id
  if(!owner)throw new SaveError('수업 소유자를 확인해 주세요.',403)
  const {data,error}=await db.from('teacher').select('auth_id').eq('id',owner).eq('approval_status','approved').single()
  if(error||!data?.auth_id)throw new SaveError('수업 권한을 확인해 주세요.',403)
  try {
    return await withTeacherTransaction(data.auth_id,ctx=>{
      if(ctx.teacherId!==owner)throw new SaveError('담당 강사가 변경되었습니다.',409)
      return work(ctx)
    })
  } catch(error){
    if(error instanceof SaveError)throw error
    throw new SaveError('변경 사항을 확인할 수 없습니다. 새로고침 후 확인해 주세요.',503)
  }
}

export async function recordHold(ctx:TeacherTransaction,classId:string,student:string,kind:string,key:string,detail:string,reason:string|null=null){
  await ctx.tx.execute(sql`insert into public.course_notice_hold(class_id,student_id,kind,event_key,detail,blocked_reason)
    select ${classId}::uuid,${student}::uuid,${kind},${key},${detail.slice(0,240)},${reason}
    where exists(select 1 from public.class_student where class_id=${classId} and student_id=${student} and left_at is null) or ${reason!==null}
    on conflict(class_id,student_id,kind,event_key) do update set blocked_reason=excluded.blocked_reason
    where excluded.blocked_reason is not null`)
}
