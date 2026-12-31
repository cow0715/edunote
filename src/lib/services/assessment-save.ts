import 'server-only'
import {sql} from 'drizzle-orm'
import {isDeepStrictEqual} from 'node:util'
import {withTeacherTransaction} from '@/lib/db/transaction'
import {SaveError} from '@/lib/db/errors'
import {lockWeek} from './week-save'
import {rows} from './course-transaction'
import {resolveAnswerReview,type AnswerDraft} from '@/lib/week-answer-review'

export function startPhotoJob(user:string,week:string,students:string[]){
  return withTeacherTransaction(user,async ctx=>{
    const group=await lockWeek(ctx,week)
    const members=await rows(ctx,sql`select student_id from public.class_student where class_id=${group}
      and student_id=any(${sql.param(students)}::uuid[]) for share`)
    if(!students.length||members.length!==students.length)throw new SaveError('학생 연결을 확인해 주세요.')
    const [job]=await rows<{id:string}>(ctx,sql`insert into public.exam_photo_job(teacher_id,week_id)
      values(${ctx.teacherId},${week}) returning id`)
    await ctx.tx.execute(sql`insert into public.exam_photo_job_item(job_id,student_id)
      select ${job.id}::uuid,unnest(${sql.param(students)}::uuid[])`)
    return job.id
  })
}

export function savePhotoGrades(user:string,week:string,job:string,grades:unknown[]){
  return withTeacherTransaction(user,async ctx=>{
    await lockWeek(ctx,week)
    const saved=await ctx.tx.execute(sql`update public.exam_photo_job_item i
      set grade_draft=d.row,grade_draft_revision=1 from jsonb_array_elements(${JSON.stringify(grades)}::jsonb) d(row),
      public.exam_photo_job j where j.id=${job} and j.week_id=${week} and j.teacher_id=${ctx.teacherId}
      and j.closed_at is null and i.job_id=j.id and i.student_id=(d.row->>'student_id')::uuid
      and i.photo_path=d.row->>'exam_photo_path' and i.ocr_results is not null and i.grade_draft is null returning i.student_id`)
    if(saved.rows.length!==grades.length)throw new SaveError('사진 채점 작업이 변경됐습니다.',409)
  })
}

type Reviewed=ReturnType<typeof resolveAnswerReview>[number]&{concept_tag_id?:string|null}
export function confirmAnswers(user:string,week:string,expected:AnswerDraft,actions:unknown,answers:Reviewed[]){
  return withTeacherTransaction(user,async ctx=>{
    await lockWeek(ctx,week)
    const [draft]=await rows<AnswerDraft&{job_id:string|null}>(ctx,sql`select * from public.week_answer_draft
      where id=${expected.id} and teacher_id=${ctx.teacherId} and week_id=${week} for update`)
    if(!draft)throw new SaveError('검토 초안을 확인해 주세요.',409)
    if(draft.status==='confirmed')return {ok:true,already_confirmed:true}
    const current=await rows(ctx,sql`select id,question_number,sub_label,question_style,correct_answer,correct_answer_text,
      source_section,source_question_number from public.exam_question where week_id=${week} and exam_type='reading' order by id for update`)
    if(!isDeepStrictEqual(current,draft.base_questions)||!isDeepStrictEqual(draft.sources,expected.sources)||
       !isDeepStrictEqual(draft.answers,expected.answers))throw new SaveError('검토 중 문항이 변경됐습니다.',409)
    const verified=resolveAnswerReview(draft,actions).map((q,i)=>({...q,concept_tag_id:answers[i]?.concept_tag_id}))
    if(!verified.length||verified.some(q=>!Number.isInteger(q.question_number)||q.question_number<1||
      q.sub_label!=null&&!/^[a-z]$/.test(q.sub_label)||
      !['objective','subjective','ox','multi_select','find_error'].includes(q.question_style)))
      throw new SaveError('문항 번호와 유형을 확인해 주세요.')
    if(!isDeepStrictEqual(verified,answers))throw new SaveError('검토 내용이 변경됐습니다.',409)
    if(!current.length){
      for(const q of verified){
        const [added]=await rows<{id:string}>(ctx,sql`insert into public.exam_question(week_id,exam_type,question_number,sub_label,
          question_style,correct_answer,correct_answer_text,grading_criteria,explanation,question_text,question_stem,
          passage,choices,source_section,source_question_number,display_order,passage_group,shared_passage,
          needs_source_image,source_image_reason,source_page,source_bbox)
          values(${week},'reading',${q.question_number},${q.sub_label??null},${q.question_style},${q.correct_answer??null},
            ${q.correct_answer_text??null},${q.grading_criteria??null},${q.explanation??null},${q.question_text??null},${q.question_stem??null},${q.passage??null},
            ${q.choices?JSON.stringify(q.choices):null}::jsonb,${q.source_section??null},${q.source_question_number??null},
            ${q.display_order??null},${q.passage_group??null},${q.shared_passage??null},${q.needs_source_image??false},${q.source_image_reason??null},
            ${q.source_page??null},${q.source_bbox?JSON.stringify(q.source_bbox):null}::jsonb) returning id`)
        if(q.concept_tag_id)await ctx.tx.execute(sql`insert into public.exam_question_tag(exam_question_id,concept_tag_id)
          select ${added.id}::uuid,id from public.concept_tag where id=${q.concept_tag_id} and teacher_id=${ctx.teacherId}`)
      }
      await ctx.tx.execute(sql`update public.week set reading_total=${verified.length},answer_sheet_path=${week+'/'+draft.id+'-source.pdf'} where id=${week}`)
    }
    if(draft.job_id)await ctx.tx.execute(sql`update public.pdf_import_job set result=coalesce(result,'{}'::jsonb)||
      '{"needs_review":false,"confirmed":true}'::jsonb where id=${draft.job_id} and status='succeeded' and teacher_id=${ctx.teacherId}`)
    await ctx.tx.execute(sql`update public.week_answer_draft set status='confirmed',reviewed_answers=${JSON.stringify(verified)}::jsonb,
      confirmed_at=now(),confirmed_by=${user} where id=${draft.id}`)
    return {ok:true,questions_parsed:verified.length,students_regraded:0,answers_deleted:0}
  })
}
