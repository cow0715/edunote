import { createServiceClient } from '@/lib/supabase/service'
import { SheetEntry, StudentList } from './sheet-entry'

const noticeLabels: Record<string,string> = {
  pending:'대기', sending:'접수 확인 중', accepted:'접수', delivered:'전달 완료', failed:'실패',
  no_config:'템플릿 설정 필요', no_phone:'동의한 번호 없음', unknown:'SOLAPI 확인 필요', superseded:'후속 기록으로 대체',
}

import { SavedLearningLog } from './learning-log'

export async function HomeworkSheets({students,fields}:{students:{id:string;name:string}[];fields:{classId:string;weekId:string;role:string}}){
  const {data,error}=await createServiceClient().from('course_homework_sheet')
    .select('*,course_homework_notice(revision,status)').eq('week_id',fields.weekId)
  if(error){
    if(['PGRST205','42P01'].includes(error.code)) return <section><h2>등원 숙제지 접수</h2><p>숙제지 DB 설정 후 사용할 수 있습니다.</p></section>
    throw error
  }
  return <section><h2 className="font-bold">학생을 선택하세요 · {data.filter(row=>students.some(s=>s.id===row.student_id)).length}/{students.length}명 기록</h2>
    <StudentList rows={students.map(student=>{
      const sheet=data.find(row=>row.student_id===student.id)
      const remaining:string[]=sheet?.remaining??[], completed:string[]=sheet?.completed??[]
      const blank=!sheet||(!sheet.learning_log&&!sheet.submitted&&!completed.length&&!remaining.length)
      const notices=[...(sheet?.course_homework_notice??[])].sort((a,b)=>b.revision-a.revision)
      return {id:student.id,name:student.name,record:<details name="sheet-student" className="rounded-xl border px-3 open:border-primary"><summary className="min-h-11 cursor-pointer content-center font-semibold">{student.name} · {sheet?
        (sheet.submitted?'제출':'미제출')+(remaining.length?' · 미완료 '+remaining.length+'개':''):'미접수'}</summary>
        {sheet?.learning_log&&<SavedLearningLog log={sheet.learning_log}/>}
        {!!completed.length&&<p>완료 · {completed.join(', ')}</p>}
        {!!notices.length&&<p>최근 숙제 알림톡 · {noticeLabels[notices[0].status]}</p>}
        {(!sheet||!sheet.submitted||remaining.length>0)&&<SheetEntry name={student.name} blank={blank} submitted={!!sheet?.submitted} key={sheet?.revision??-1}
          fields={{...fields,op:'homeworkSheet',studentId:student.id,revision:String(sheet?.revision??-1)}}
          label={!sheet?'숙제지 저장':sheet.checks===0?'재확인 저장':sheet.checks===1?'재재확인 저장':'완료 항목 반영'}>
            <fieldset><legend>이번에 완료한 항목을 체크하세요</legend>{remaining.map(item=><label key={item} className="flex min-h-11 items-center gap-2">
              <input type="checkbox" name="completed" value={item}/>{item}</label>)}</fieldset>
          {!blank&&<label>학생이 적은 질문 <textarea name="question" maxLength={1000} className="block w-full rounded-xl border p-2"/></label>}
        </SheetEntry>}
      </details>}
    })}/>
  </section>
}
