import {AssistantRosterList} from './assistant-roster-list'
import {staffClasses} from '@/lib/course-access'
import {createServiceClient} from '@/lib/supabase/service'
import {withTeacherTransaction,lockClass} from '@/lib/db/transaction'
import {registerStudent,editStudent} from '@/lib/services/students'
import {noticeRoster} from './notice-data'
import {AssistantInvite} from './registration-invite'
import {defaults,events,type Kind} from '@/lib/notice-center'
import {noticePlan} from '@/lib/notice-planning'
import {koreanKakaoMobile} from '@/lib/course-kakao-phone'
import {sql} from 'drizzle-orm'
import {redirect} from 'next/navigation'
import {revalidatePath} from 'next/cache'
import {z} from 'zod'
import {Button} from '@/components/ui/button'
import {Input} from '@/components/ui/input'

export async function assistantScope(classId:string){
  const group=(await staffClasses(true)).classes.find(g=>g.id===classId)
  if(!group||!z.string().uuid().safeParse(classId).success)throw Error('담당 반을 확인하세요.')
  const db=createServiceClient()
  const {data:course}=await db.from('class').select('teacher_id').eq('id',classId).is('archived_at',null).single()
  if(!course)throw Error('담당 반을 확인하세요.')
  const teacher=course.teacher_id
  const {data:owner}=await db.from('teacher').select('auth_id').eq('id',teacher).eq('approval_status','approved').single()
  if(!owner?.auth_id)throw Error('강사 승인이 필요합니다.')
  return {db,teacher,classes:[group],authId:owner.auth_id}
}

function rosterContext(weekId:unknown,fromTab:unknown,record:unknown){
  const query=new URLSearchParams()
  const week=z.string().uuid().safeParse(weekId)
  if(week.success)query.set('weekId',week.data)
  const tab=z.enum(['mock','vocab','work']).safeParse(fromTab)
  const section=z.enum(['attendance','sheets','questions','add','history']).safeParse(record)
  if(tab.success)query.set('fromTab',tab.data)
  if(section.success)query.set('record',section.data)
  return query
}

export async function assistantUpdate(classId:string,form:FormData){
  'use server'
  const scope=await assistantScope(classId)
  let result='error'
  try{
    const action=z.enum(['create','rename']).parse(form.get('action'))
    const id=action==='create'?'':z.string().uuid().parse(form.get('id'))
    const name=z.string().trim().min(1).max(200).parse(form.get('name'))
    await withTeacherTransaction(scope.authId,async ctx=>{
      if(ctx.teacherId!==scope.teacher||(await lockClass(ctx,classId)).archived_at)throw Error()
      if(action==='rename'){
        const active=await ctx.tx.execute(sql`select student_id from public.class_student where class_id=${classId}::uuid and student_id=${id}::uuid and left_at is null and joined_at<=now() for update`)
        if(!active.rows.length)throw Error()
        await editStudent(ctx,id,{name})
      }else{
        function mobile(key:string){
          const raw=z.string().trim().max(30).parse(form.get(key))
          if(!raw&&key!=='phone')return null
          const value=koreanKakaoMobile(raw)
          if(!value)throw Error()
          return value
        }
        await registerStudent(ctx,{class_id:classId,name,phone:mobile('phone'),mother_phone:mobile('mother_phone'),father_phone:mobile('father_phone')})
      }
    })
    result='saved'
  }catch{result='error'}
  revalidatePath('/course/manage')
  const context=rosterContext(form.get('weekId'),form.get('fromTab'),form.get('record'))
  redirect('/course/manage?role=assistant&tab=roster&classId='+classId+'&result='+result+(context.size?'&'+context:''))
}

export async function AssistantRoster({classId,result,weekId,fromTab,record}:{classId:string;result?:string;weekId?:string;fromTab?:string;record?:string}){
  const context=rosterContext(weekId,fromTab,record)
  const fields=Array.from(context,([key,value])=><input key={key} type="hidden" name={key} value={value}/>)
  const back=new URLSearchParams(context)
  back.set('tab',back.get('fromTab')??'work')
  back.delete('fromTab')
  const scope=await assistantScope(classId)
  const {db,teacher,classes}=scope
  const [members,settings,history]=await Promise.all([
    noticeRoster(scope,classId),
    db.from('course_notice_settings').select('scope,config').eq('teacher_id',teacher).in('scope',['all',classId]),
    db.from('course_notice_hold').select('id,student_id,kind,created_at').neq('kind','mock').eq('class_id',classId).order('created_at',{ascending:false}).limit(50)
  ])
  if(settings.error||history.error)throw Error('알림 정보를 불러오지 못했습니다.')
  const config=settings.data.find(s=>s.scope===classId)??settings.data.find(s=>s.scope==='all')
  const plan=noticePlan(classes,members,config?.config??defaults(),{},new Date())
  const save=assistantUpdate.bind(null,classId)
  return <main className="course-workspace mx-auto max-w-2xl space-y-4 p-4 text-sm [overflow-wrap:anywhere]">
    <a className="inline-flex min-h-11 items-center underline" href={'/course/manage?role=assistant&classId='+classId+'&'+back}>← 수업 운영</a>
    <h1 className="text-2xl font-bold tracking-tight">{classes[0].name} · 학생 관리 ({members.length}명)</h1>
    <p>연락처 변경은 강사에게 요청하세요.</p>
    {result&&<p role="status">{result==='saved'?'학생 정보를 저장했습니다.':'저장하지 못했습니다. 번호 중복과 등록 상태를 확인하세요.'}</p>}
    <details className="rounded-xl border px-4"><summary className="cursor-pointer py-4 font-semibold">학생 등록</summary>
      <form action={save} className="space-y-3 pb-4">{fields}
        <input type="hidden" name="action" value="create"/>
        {Object.entries({name:'이름',phone:'학생 휴대폰',mother_phone:'어머니 휴대폰 (선택)',father_phone:'아버지 휴대폰 (선택)'}).map(([key,label])=><label className="block" key={key}>{label}<Input className="min-h-12 text-base" name={key} type={key==='name'?'text':'tel'} required={key==='name'||key==='phone'}/></label>)}
        <Button className="min-h-12 w-full" variant="action">이 반에 등록</Button>
      </form>
    </details>
    <details className="rounded-xl border px-4"><summary className="cursor-pointer py-4 font-semibold">알림 예정 및 보류 이력</summary>
      <h2 className="font-bold">시뮬레이션 · 실제 발송 상태는 알림 관리에서 확인</h2>
      {plan.conditional.map(r=><p key={r.kind}>{events[r.kind][0]} · {r.audience} · {r.timing}</p>)}
      {plan.scheduled.map(r=><p key={r.id}>{r.name} · {r.role} · {r.time} · {r.status}</p>)}
      {!plan.scheduled.length&&!plan.conditional.length&&<p>예정된 알림이 없습니다.</p>}
      <h2 className="mt-4 font-bold">최근 보류 이력 (최대 50건)</h2>
      {!history.data.length&&<p>보류 이력이 없습니다.</p>}
      {history.data.map(h=><p key={h.id} className="py-2">{new Date(h.created_at).toLocaleDateString('ko-KR',{timeZone:'Asia/Seoul'})} · {members.find(m=>m.id===h.student_id)?.name??'이전 학생'} · {events[h.kind as Kind]?.[0]??'알림'}</p>)}
    </details>
    <AssistantRosterList items={members.map(m=>({id:m.id,name:m.name,linked:!!m.linked,content:<details>
      <summary className="cursor-pointer py-4"><span className="inline-flex max-w-[90%] flex-wrap items-center gap-x-3 gap-y-1 align-middle"><b className="text-base">{m.name}</b><span className="tabular-nums text-muted-foreground">{m.phone}</span><span className="text-[13px] font-medium">{m.linked?'가입 완료':'가입 확인 필요'}</span></span></summary>
      <form action={save} className="flex gap-2">{fields}
        <input type="hidden" name="id" value={m.id}/><input type="hidden" name="action" value="rename"/>
        <Input className="min-h-12 text-base" name="name" aria-label="학생 이름" defaultValue={m.name} required/><Button className="h-11" variant="outline">이름 수정</Button>
      </form>
      <AssistantInvite classId={classId} member={m} invitation={{student:config?.config?.rules?.invite?.text,parent:config?.config?.parentInvite}}/>
    </details>}))}/>
  </main>
}
