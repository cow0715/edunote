import { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { classifyCourseItems, type CourseTag } from '@/lib/course-taxonomy'
import { getDefaultMockExamQuestionType } from '@/lib/mock-exam'
import { QUESTION_TYPE_LABELS } from '@/components/exam-bank/constants'

const migration = readFileSync('supabase/migrations/20261215114034_course_exam_taxonomy.sql','utf8')

it('기존 성적 연결을 보존하고 강사별 분류, 재실행, 45문항과 가져오기 유형을 검증한다', async () => {
  const db = new PGlite()
  try {
    await db.exec(`
      create table teacher (id integer primary key);
      create table concept_category (id uuid primary key default gen_random_uuid(), teacher_id integer not null,
        name text, sort_order integer, unique(teacher_id,name));
      create table concept_tag (id uuid primary key default gen_random_uuid(), teacher_id integer not null,
        name text, sort_order integer, concept_category_id uuid references concept_category on delete set null,
        unique(teacher_id,concept_category_id,name));
      create table exam_question_tag (score integer, tag_id uuid references concept_tag on delete cascade);
      insert into teacher values (1),(2);
      insert into concept_category(teacher_id,name) values (1,'글의 흐름');
      insert into concept_tag(teacher_id,name,concept_category_id) select 1,'순서',id from concept_category;
      insert into exam_question_tag select 97,id from concept_tag;
    `)
    const legacy = () => db.query('select e.*, t.name, t.concept_category_id from exam_question_tag e join concept_tag t on t.id=e.tag_id')
    const before = await legacy()
    await db.exec(migration)
    const catalog = async () => (await db.query<CourseTag>(`
      select t.id, t.name, t.course_code code, c.id "categoryId", c.name "categoryName"
      from concept_tag t join concept_category c on c.id=t.concept_category_id
      where t.exam_scope='csat' and t.teacher_id=1 order by c.sort_order,t.sort_order`)).rows
    const tags = await catalog()
    expect(new Set(tags.map(tag => tag.categoryId)).size).toBe(8)
    expect(tags.length).toBe(43)
    const paper = Array.from({length:45},(_,i)=>({ type:getDefaultMockExamQuestionType(i+1) }))
    const full = classifyCourseItems(paper,tags)
    expect(full.filter(row => !row.tagId)).toEqual([])
    expect(full.slice(0,17).every(row=>row.categoryName==='듣기')).toBe(true)
    expect(full[20].type).toBe('함축 의미')
    expect(full[43].type).toBe('장문 지칭')
    const labels = Object.entries(QUESTION_TYPE_LABELS).filter(([code])=>code!=='other')
    const packaged = classifyCourseItems(labels.flatMap(([code,name])=>[{type:name},{type:code}]),tags)
    expect(packaged.filter(row=>!row.tagId)).toEqual([])
    await db.exec("update concept_tag set name='순서 추론' where teacher_id=1 and course_code='order'")
    await db.exec(migration)
    const renamed = await catalog()
    expect(renamed.map(row=>row.id)).toEqual(tags.map(row=>row.id))
    expect(classifyCourseItems([{type:'순서'}],renamed)[0].type).toBe('순서 추론')
    expect((await legacy()).rows).toEqual(before.rows)
    for (const condition of ["teacher_id=2 and course_code='detail'", "exam_scope='legacy'"]) {
      await expect(db.exec("update concept_tag set concept_category_id=(select id from concept_category where "+condition+") where teacher_id=1 and course_code='order'")).rejects.toThrow()
    }
  } finally {
    await db.close()
  }
}, 30000)
