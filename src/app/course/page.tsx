import { requiresCoursePhone } from '@/lib/course-kakao-phone'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { activeClasses, courseIdentity } from '@/lib/course-access'
import { createServiceClient } from '@/lib/supabase/service'
import { ActionForm } from '@/components/course/action-form'

export default async function CourseLogin({searchParams}:{searchParams:Promise<{login?:string;connect?:string}>}){
  const query=await searchParams
  const account=await courseIdentity()
  const requirePhone = requiresCoursePhone()
  const scopeError = requirePhone && query.login === 'scope'
  let needsPhone = requirePhone && query.login === 'phone'
  if(account&&!query.connect&&!needsPhone&&!scopeError){
    const db=createServiceClient()
    // The dev and production databases receive the migration separately.
    const member = await db.from('course_membership').select('*')
      .eq('kakao_id',account).not('student_id','is',null).maybeSingle()
    if (member.error) throw member.error
    const id = member.data?.student_id
    needsPhone = requirePhone && !!member.data?.student_id && 'kakao_phone' in member.data && !member.data.kakao_phone
    if(id&&!needsPhone&&(await activeClasses(id)).length){
      const {data,error}=await db.from('student').select('share_token').eq('id',id).single()
      if(error)throw error
      redirect('/share/'+data.share_token)
    }
    const {data,error}=await db.from('course_membership').select('id').eq('kakao_id',account).not('class_id','is',null).limit(1)
    if(error)throw error
    if(data?.length&&!needsPhone)redirect('/course/manage?role=assistant')
  }
  return <main className="mx-auto grid max-w-[430px] gap-4 px-4 py-10"><h1 className="text-2xl font-bold">수능반 로그인</h1>
    {query.login==='retry'&&<p role="status">카카오 로그인을 완료하지 못했습니다. 다시 시도해 주세요.</p>}
    {scopeError ? <p role="alert">학원 카카오 앱에서 전화번호 동의를 요청할 수 없습니다. 담당 강사에게 전화번호 동의항목 설정을 요청해 주세요.</p> : account && !needsPhone ? <>
      <p>담당 강사에게 받은 코드를 입력해 주세요.</p>
      <ActionForm fields={{op:'claim'}} label="계정 연결"><input name="code" aria-label="일회용 초대코드" placeholder="일회용 초대코드" required /></ActionForm>
      <Link href="/course">내 수업 열기</Link>
      {requirePhone && <form action="/api/auth/course/login"><button className="min-h-11">학생 전화번호 동의하기</button></form>}
      <ActionForm fields={{op:'logout'}} label="로그아웃"/>
    </> : <>
      {needsPhone && <p role="status">재시험 알림을 받을 국내 휴대전화 번호를 확인해 주세요. 카카오계정에 번호를 등록하고 전화번호 제공에 동의하면 계속할 수 있습니다.</p>}
      {requirePhone && <p>학생은 카카오계정의 전화번호 제공에 동의하고, 이 번호로 단어 재시험 알림톡을 받습니다.</p>}
      <form action="/api/auth/course/login"><button className="min-h-11 w-full rounded-xl bg-primary px-4 py-3 font-bold text-primary-foreground">{needsPhone ? '카카오 전화번호 동의하기' : '학생 카카오로 가입·로그인'}</button></form>
      <form action="/api/auth/course/login"><input type="hidden" name="role" value="assistant"/><button className="min-h-11">조교 카카오 로그인</button></form>
    </>}
    <Link href="/login">강사 로그인</Link></main>
}
