import { connection } from 'next/server'
import { ArrowLeft } from 'lucide-react'
import { askPrivacy } from '@/app/api/homepage/privacy'
import s from '../ask.module.css'

export const metadata = { title: '개인정보 처리 안내 | 추지혜 영어', robots: { index: false, follow: false } }

export default async function QuestionPrivacy() {
  await connection()
  const {contact,url}=askPrivacy()
  const board=process.env.NODE_ENV==='development'?'/teacher#questions':'https://chujihye.pages.dev/qna'
  return <main className={s.page}>
    <div className={s.wrap}>
      <header><a href={board}><ArrowLeft size={18}/>Q&A</a></header>
      <h1>개인정보 처리 안내</h1>
      {url && <p className="mb-6"><a className="font-bold underline" href={url} rel="noreferrer">전체 개인정보 처리방침 보기</a></p>}
      {(!contact || !url) && <p className="mb-6 text-sm">검토용 안내입니다. 운영 전 보관 기준과 문의처, 전체 처리방침을 확정할 예정입니다.</p>}
      <article className="space-y-5 pb-8 leading-7">
        <h2 className="font-bold text-lg">질문 로그인과 작성</h2>
        <p>만 14세 미만인 경우 보호자가 본인 계정으로 자녀의 개인정보를 제외하고 문의해 주세요.</p>
        <p>작성자를 구분하기 위해 카카오 계정에서 변환한 식별값을 사용합니다. 질문 전용 로그인 쿠키는 최대 24시간 유지되며 게시판에서 로그아웃할 수 있습니다. 질문 로그인에는 전화번호를 요청하지 않습니다.</p>
        <p>답변을 위해 분류, 제목, 내용과 선택한 사진을 저장합니다. 글과 사진에 이름, 연락처, 학교 등 개인을 알아볼 수 있는 정보를 넣지 마세요.</p>
        <h2 className="font-bold text-lg">공개 범위와 동의 철회</h2>
        <p>기본은 비공개입니다. 공개에 동의한 뒤 운영자가 승인하면 제목, 내용과 답변을 누구나 읽을 수 있습니다. 동의 시점과 안내문 버전을 기록하며 사진은 공개하지 않습니다. 공개에 동의하지 않아도 답변을 받을 수 있습니다.</p>
        <p><a href="/ask?view=mine" className="underline">내 질문</a>에서 공개 동의를 철회하거나 글을 삭제할 수 있습니다. 홈페이지에서 내린 내용도 이미 저장한 사본이나 외부 검색 결과에 남아 있을 수 있습니다.</p>
        <h2 className="font-bold text-lg">보관과 삭제</h2>
        <p>열람 기한은 질문·답변은 등록 후 1년, 사진은 최초 답변 후 30일과 등록 후 90일 중 먼저 도래하는 날까지입니다. 기한이 지나거나 삭제 요청을 접수하면 해당 기록의 열람을 중단합니다. 사진만 만료된 경우 글은 남습니다. 파기 대상인 질문·답변·첨부 사진의 원본은 매일 실행되는 예약 작업으로 삭제합니다.</p>
        <p>질문 게시판에서 로그아웃해도 ‘내 수업’ 로그인은 유지됩니다. 카카오 앱 연결을 해제하면 질문 세션과 공개를 중단하고 게시글을 삭제 대상으로 처리합니다.</p>
        <h2 className="font-bold text-lg">문의와 권리 행사</h2>
        {contact?<p>열람, 정정, 삭제, 처리 정지와 동의 철회 문의<br/>{contact}</p>:
          <a className="underline" href={process.env.NODE_ENV==='development'?'/teacher#contact':'https://chujihye.pages.dev/consult'}>문의처 설정 전 · 홈페이지 수강 문의 보기</a>}
        <p>게시판에서 직접 삭제하기 어렵다면 문의처로 요청해 주세요. 본인 확인에 필요한 범위에서 질문을 확인합니다. 비밀번호나 인증번호는 보내지 마세요.</p>
      </article>
    </div>
  </main>
}
