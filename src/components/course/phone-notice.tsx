export function PhoneNotice({parent=false}:{parent?:boolean}){
  return <section className="space-y-2 text-sm leading-6 text-[var(--share-body2)]">
    <h2 className="font-bold text-[var(--share-ink)]">수업 연결에 카카오계정 전화번호가 필요해요</h2>
    <p>가입하거나 다시 연결할 때 카카오 전화번호와 명부에 등록된 {parent?'보호자':'학생'} 번호가 일치해야 해요. 제공받은 번호는 명부 확인과 계정 연결에만 사용해요.</p>
    <p>동의하지 않았다면 개인 가입 링크를 다시 열어 동의해 주세요. 번호가 없거나 다르면 담당 선생님께 문의해 주세요.</p>
    <p>가입 안내와 수업 알림은 명부 번호로 알림톡만 보내요.</p>
    <a className="inline-flex min-h-11 items-center font-semibold underline underline-offset-4" href="https://chujihye.com/privacy" target="_blank" rel="noreferrer">개인정보 처리방침</a>
  </section>
}
