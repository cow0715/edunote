import { requiresCoursePhone } from '@/lib/course-kakao-phone'
import Link from 'next/link'
import { ActionForm } from '@/components/course/action-form'

export default function CourseAccount(){
  return <main className="mx-auto grid max-w-[430px] gap-4 p-5"><h1 className="text-xl font-bold">수능반 계정</h1>
    <Link href="/course">내 수업으로</Link><Link href="/course?connect=1">초대코드 연결</Link>
    {requiresCoursePhone() && <form action="/api/auth/course/login"><button className="min-h-11">학생 알림톡 전화번호 다시 연결</button></form>}
    <form action="/api/auth/course/login"><input type="hidden" name="switch" value="1"/><button className="min-h-11">다른 학생 카카오계정으로 로그인</button></form>
    <form action="/api/auth/course/login"><input type="hidden" name="switch" value="1"/><input type="hidden" name="role" value="assistant"/><button className="min-h-11">다른 조교 카카오계정으로 로그인</button></form>
    <ActionForm fields={{op:'logout'}} label="카카오 학습 세션 로그아웃"/></main>
}
