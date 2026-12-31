import { ChoiceInput } from '@/components/ui/interaction'
import { Textarea as FieldTextarea } from '@/components/ui/textarea'
import { pendingNoticeLabel } from '@/lib/course-retry-delivery'
import { stages, summary } from '@/lib/homework-sheet'
import { createServiceClient } from '@/lib/supabase/service'
import { AssistantSheetPanel } from './course-panel'
import { SheetEntry, StudentList } from './sheet-entry'

const noticeLabels: Record<string,string> = {
  get pending() { return pendingNoticeLabel('homework') }, sending:'접수 확인 중', accepted:'접수', delivered:'전달 완료', failed:'실패',
  skipped:'미발송 · 가입 및 수강 상태 확인', no_config:'템플릿 설정 필요', no_phone:'명부 번호 누락 또는 오류', unknown:'SOLAPI 확인 필요', superseded:'후속 기록으로 대체',
}

import { SavedLearningLog } from './learning-log'
import { HomeworkChecklist } from './homework-checklist'

export async function HomeworkSheets({students,fields,questions,tasks,studentManaged}:{studentManaged?:boolean;tasks?:string[]|null;questions:{student_id:string|null;title:string;staff_note:string|null}[];students:{id:string;name:string}[];fields:{classId:string;weekId:string;role:string}}){
  const {data,error}=await createServiceClient().from('course_homework_sheet')
    .select('*,course_homework_notice(revision,status,items,stage)').eq('week_id',fields.weekId)
  if(error){
    if(['PGRST205','42P01'].includes(error.code)) return <section><h2>등원 숙제지 접수</h2><p>숙제지 DB 설정 후 사용할 수 있습니다.</p></section>
    throw error
  }
  if(studentManaged&&tasks?.length){
    const review=<section className="grid gap-3">
      <h2 className="font-bold">학생 과제 제출</h2>
      {students.map(student=>{
        const sheet=data.find(row=>row.student_id===student.id)
        return <div key={student.id} className="min-w-0 rounded-panel bg-card p-4">
          <p className="flex flex-wrap items-center justify-between gap-2 font-semibold"><span>{student.name}</span><span className={sheet?.submitted?'text-[var(--share-blue-deep)]':'text-muted-foreground'}>{sheet?.submitted?'제출 완료':'미제출'}</span></p>
          {sheet?.submitted&&<ul className="mt-2 divide-y">
            {[...sheet.completed,...sheet.remaining].map(item=><li key={item} className="flex justify-between gap-3 py-2">
              <span>{item}</span><span className="shrink-0 text-muted-foreground">{sheet.completed.includes(item)?'완료':'미완료'}</span>
            </li>)}
          </ul>}
          {sheet?.submitted&&<details key={sheet.revision}>
            <summary className="min-h-11 cursor-pointer content-center text-sm font-semibold">과제 체크 수정</summary>
            <HomeworkChecklist staff tasks={tasks} completed={sheet.completed}
              fields={{...fields,studentId:student.id,revision:String(sheet.revision)}}/>
          </details>}
        </div>
      })}
    </section>
    return fields.role==='assistant'?<AssistantSheetPanel>{review}</AssistantSheetPanel>:review
  }
  const content = <section className="min-w-0">
    <StudentList key={fields.weekId} rows={[...students].sort((a,b)=>a.name.localeCompare(b.name,'ko')||a.id.localeCompare(b.id)).map(student=>{
      const sheet=data.find(row=>row.student_id===student.id)
      const remaining:string[]=sheet?.remaining??[], completed:string[]=sheet?.completed??[]
      const blank=!sheet||(!sheet.learning_log&&!sheet.submitted&&!completed.length&&!remaining.length)
      const info=sheet?summary(sheet):null
      const group=info?.status==='확인 필요'?'미완료':info?.status??'미접수'
      const stage=info?.stage??0
      const next=stage===2?'보완 완료 반영':stages[stage+1]+' 확정'
      const notices=[...(sheet?.course_homework_notice??[])].sort((a,b)=>b.revision-a.revision)
      return {id:student.id,name:student.name,group,heading:<>{student.name} · {info?.status??'미접수'}
        {remaining.length>0&&' '+remaining.length+'개'}{sheet&&' · '+stages[stage]}</>,record:<>
        {sheet?.learning_log&&<SavedLearningLog log={sheet.learning_log} questions={questions.filter(q=>q.student_id===student.id)}/>}
        {!sheet?.learning_log&&questions.filter(q=>q.student_id===student.id).map((q,i)=>
          <div key={i} className="rounded-xl bg-muted p-3 text-sm whitespace-pre-wrap break-words">
            <p>기록한 질문 · {q.title}</p>
            {q.staff_note&&<p className="mt-1 text-muted-foreground">답변 · {q.staff_note}</p>}
          </div>)}
        {!!completed.length&&<p>완료 · {completed.join(', ')}</p>}
        {notices.map(n=><p className="text-xs text-muted-foreground" key={n.revision}>
          {stages[n.stage]} · {n.items.join(', ')} · 알림톡 {noticeLabels[n.status]??n.status}</p>)}
        {!!info?.madeUp.length&&<p>보완 완료 · {info.madeUp.join(', ')}</p>}
        {sheet&&!sheet.submitted&&!notices.length&&<p>미제출 알림 내역 없음</p>}
        {(!sheet||(sheet.submitted&&remaining.length>0))&&<SheetEntry name={student.name} blank={blank&&!tasks?.length} submitted={!!sheet?.submitted} key={sheet?.revision??-1}
          fields={{...fields,op:'homeworkSheet',studentId:student.id,revision:String(sheet?.revision??-1)}}
          label={!sheet?'숙제 검사 확정':next}>
            {blank&&tasks?.length?<fieldset className="grid gap-2"><legend>미완료 항목만 체크를 해제하세요</legend>
            <input type="hidden" name="taskVersion" value={JSON.stringify(tasks)}/>
            {tasks.map(t=><label key={t} className="flex min-h-11 items-center gap-2"><ChoiceInput type="checkbox" defaultChecked className="size-5 accent-primary" name="doneTask" value={t}/>{t}</label>)}
            <label>학생이 적은 질문<FieldTextarea name="question" maxLength={1000} className="block w-full rounded-xl border p-2 text-base sm:text-sm"/></label></fieldset>:<fieldset className="min-w-0"><legend>이번에 완료한 항목만 체크하세요</legend>
              <p className="text-xs text-muted-foreground">{stage===2?'보완한 항목을 반영합니다. 추가 알림은 보내지 않아요.':stage===1?'재재확인 후에도 남은 항목은 학생과 보호자에게 안내합니다.':'미완료 항목을 모아 학생에게 안내합니다.'}</p>{remaining.map(item=><label key={item} className="flex min-h-11 items-center gap-2">
              <ChoiceInput type="checkbox" className="size-5 accent-primary" name="completed" value={item}/>{item}</label>)}</fieldset>}
          {!blank&&<label>추가 질문 (선택) <FieldTextarea name="question" maxLength={1000} className="block min-w-0 w-full rounded-xl border p-2 text-base sm:text-sm"/></label>}
        </SheetEntry>}
      </>}
    })}/>
  </section>
  return fields.role==='assistant' ? <AssistantSheetPanel>{content}</AssistantSheetPanel> : content
}
