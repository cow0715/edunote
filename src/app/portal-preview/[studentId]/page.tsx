import {StudentTask} from '@/app/course/task/student-task'
import {StudentQuestions} from '@/app/course/questions/student-questions'
import {notFound} from 'next/navigation'
import {getAuth,getTeacherId} from '@/lib/api'
import {createServiceClient} from '@/lib/supabase/service'
import {loadShareAccess} from '@/lib/share-access'
import {withTeacherTransaction} from '@/lib/db/transaction'
import {studentClinic} from '@/lib/services/clinic-enrollments'
import {previewPosts} from '@/app/api/homepage/board/server'
import {buildReport} from '@/app/api/share/[token]/report'
import {LearningPortal} from '@/components/course/learning-portal'
import {PortalPreview} from '@/components/course/portal-preview'

export const metadata={title:'읽기 전용 미리보기',robots:{index:false,follow:false}}

export default async function PreviewPage({params,searchParams}:{
  params:Promise<{studentId:string}>
  searchParams:Promise<{role?:string;periodId?:string;view?:string;task?:string;filter?:string;page?:string;weekId?:string;question?:string}>
}) {
  const {studentId}=await params
  const {role,periodId,view,task,filter,page,weekId,question}=await searchParams
  const uuid=/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i
  if(!uuid.test(studentId)||(periodId&&!uuid.test(periodId))||(role!=='student'&&role!=='parent'))notFound()
  const {supabase,user}=await getAuth()
  if(!user||user.app_metadata?.assistant)notFound()
  const teacher=await getTeacherId(supabase,user.id)
  if(!teacher)notFound()
  const {data:student,error}=await supabase.from('student').select('id,teacher_id,name,school,grade')
    .eq('teacher_id',teacher).eq('id',studentId).maybeSingle()
  if(error)throw error
  if(!student)notFound()
  const access=await loadShareAccess(createServiceClient(),student.id)
  if(!access.canView)return <main className="mx-auto max-w-md p-6">현재 수강 중인 반이 없어 미리볼 수 없어요.</main>
  if(role==='student'&&view){
    if((weekId&&!uuid.test(weekId))||(question&&!uuid.test(question)))notFound()
    const isTask=['vocab','omr','homework'].includes(view)
    if(isTask?(!task||!uuid.test(task)):view!=='questions')notFound()
    return <PortalPreview snapshot={{posts:[]}}>
      <header data-preview-switch className="sticky top-0 z-50 flex flex-wrap items-center justify-center gap-x-4 bg-background p-2 text-sm">
        <strong>{student.name} · 읽기 전용</strong>
        <a className="inline-flex min-h-11 items-center font-semibold text-primary" href="?role=student&tab=home">홈으로 돌아가기</a>
        <a className="inline-flex min-h-11 items-center font-semibold text-primary" href="?role=student&tab=menu">전체 메뉴로</a>
      </header>
      {isTask&&task?<div inert className="[&_button]:opacity-50 [&_input]:opacity-60"><StudentTask preview kind={view} id={task} studentId={student.id}/></div>:
        <StudentQuestions student={student.id} query={{filter,page,weekId,question}}/>}
    </PortalPreview>
  }
  const [response,posts,clinic]=await Promise.all([
    buildReport(student,access,periodId??null,false,role==='student'),
    previewPosts(student,role==='parent'),
    role==='student'&&!periodId?withTeacherTransaction(user.id,ctx=>studentClinic(ctx,student.id)).catch(()=>null):undefined,
  ])
  if(!response.ok)notFound()
  return <>
    <header data-preview-switch className="sticky top-0 z-40 flex flex-wrap items-center justify-center gap-3 bg-background px-3 py-2 text-sm shadow-sm">
      <strong>{student.name} · 읽기 전용</strong>
      {(['student','parent'] as const).map(value=><a key={value} aria-current={value===role?'page':undefined}
        className="inline-flex min-h-11 items-center rounded-xl px-4 font-semibold aria-[current=page]:bg-primary aria-[current=page]:text-primary-foreground"
        href={'?role='+value+(periodId?'&periodId='+periodId:'')}>{value==='student'?'학생':'학부모'}</a>)}
    </header>
    {clinic===null&&<p role="status" className="p-3 text-center text-sm">클리닉 일정을 불러오지 못했어요.</p>}
    <PortalPreview snapshot={{posts,clinic:clinic??undefined}}>
      <LearningPortal id={student.id} token="" audience={role} periodId={periodId} previewReport={await response.json()}/>
    </PortalPreview>
  </>
}
