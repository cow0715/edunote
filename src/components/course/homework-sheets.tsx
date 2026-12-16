import { pendingNoticeLabel } from '@/lib/course-retry-delivery'
import { stages, summary } from '@/lib/homework-sheet'
import { createServiceClient } from '@/lib/supabase/service'
import { SheetEntry, StudentList } from './sheet-entry'

const noticeLabels: Record<string,string> = {
  get pending() { return pendingNoticeLabel('homework') }, sending:'접수 확인 중', accepted:'접수', delivered:'전달 완료', failed:'실패',
  no_config:'템플릿 설정 필요', no_phone:'동의한 번호 없음', unknown:'SOLAPI 확인 필요', superseded:'후속 기록으로 대체',
}

import { SavedLearningLog } from './learning-log'

export async function HomeworkSheets({students,fields,questions}:{questions:{student_id:string|null;title:string;staff_note:string|null}[];students:{id:string;name:string}[];fields:{classId:string;weekId:string;role:string}}){
  const {data,error}=await createServiceClient().from('course_homework_sheet')
    .select('*,course_homework_notice(revision,status,items,stage)').eq('week_id',fields.weekId)
  if(error){
    if(['PGRST205','42P01'].includes(error.code)) return <section><h2>등원 숙제지 접수</h2><p>숙제지 DB 설정 후 사용할 수 있습니다.</p></section>
    throw error
  }
  return <section className="min-w-0"><h2 className="font-bold">학생을 선택하세요 · {data.filter(row=>students.some(s=>s.id===row.student_id)).length}/{students.length}명 기록</h2>
    <StudentList key={fields.weekId} rows={[...students].sort((a,b)=>a.name.localeCompare(b.name,'ko')||a.id.localeCompare(b.id)).map(student=>{
      const sheet=data.find(row=>row.student_id===student.id)
      const remaining:string[]=sheet?.remaining??[], completed:string[]=sheet?.completed??[]
      const blank=!sheet||(!sheet.learning_log&&!sheet.submitted&&!completed.length&&!remaining.length)
      const info=sheet?summary(sheet):null
      const group=info?.status==='확인 필요'?'미완료':info?.status??'미접수'
      const stage=info?.stage??0
      const next=stage===2?'보완 완료 반영':stages[stage+1]+' 저장'
      const notices=[...(sheet?.course_homework_notice??[])].sort((a,b)=>b.revision-a.revision)
      return {id:student.id,name:student.name,group,heading:<>{student.name} · {info?.status??'미접수'}
        {remaining.length>0&&' '+remaining.length+'개'}{sheet&&' · '+stages[stage]}</>,record:<>
        {sheet?.learning_log&&<SavedLearningLog log={sheet.learning_log} questions={questions.filter(q=>q.student_id===student.id)}/>}
        {!!completed.length&&<p>완료 · {completed.join(', ')}</p>}
        {notices.map(n=><p className="text-xs text-muted-foreground" key={n.revision}>
          {stages[n.stage]} · {n.items.join(', ')} · 알림톡 {noticeLabels[n.status]??n.status}</p>)}
        {!!info?.madeUp.length&&<p>보완 완료 · {info.madeUp.join(', ')}</p>}
        {sheet&&!sheet.submitted&&!notices.length&&<p>미제출 알림 내역 없음</p>}
        {(!sheet||(sheet.submitted&&remaining.length>0))&&<SheetEntry name={student.name} blank={blank} submitted={!!sheet?.submitted} key={sheet?.revision??-1}
          fields={{...fields,op:'homeworkSheet',studentId:student.id,revision:String(sheet?.revision??-1)}}
          label={!sheet?'숙제지 저장':next}>
            <fieldset className="min-w-0"><legend>이번에 완료한 항목만 체크하세요</legend>
              <p className="text-xs text-muted-foreground">{stage===2?'보완한 항목을 반영합니다. 추가 알림은 보내지 않아요.':'체크하지 않은 항목은 미완료로 남고 알림 대상이 됩니다.'}</p>{remaining.map(item=><label key={item} className="flex min-h-11 items-center gap-2">
              <input type="checkbox" name="completed" value={item}/>{item}</label>)}</fieldset>
          {!blank&&<label>학생이 적은 질문 <textarea name="question" maxLength={1000} className="block min-w-0 w-full rounded-xl border p-2 text-base sm:text-sm"/></label>}
        </SheetEntry>}
      </>}
    })}/>
  </section>
}
