# 홈페이지 질문 연동 · Share 회신

2026-12-14 개발 작업본 기준. 카카오 로그인과 신규 접수는 모두 기본 꺼짐이다. 운영 적용과 실제 DB 변경은 하지 않았다.

## 연결 계약

- 질문 작성은 `/api/auth/course/login?intent=ask&view=write`로 시작해 `/ask?view=write`로 돌아온다. 조회는 같은 경로에서 `view=mine`을 쓴다. 생략 시 mine이다. 검증된 취소와 인증 실패에는 `&login=retry`를 붙인다. 유효한 요청을 특정할 수 없다면 mine에서 재시도하고, 연동 중단 상태에서는 503으로 중단한다.
- 로그인 시작과 콜백에서 질문 기능 활성 여부와 설정한 콜백 호스트를 확인한다. 카카오 앱은 수업과 같고 별도의 전화번호 동의를 요청하지 않는다. [카카오 토큰 정보 조회](https://developers.kakao.com/docs/ko/kakaologin/rest-api)에서 확인한 회원번호만 질문 세션 함수에 넘긴다. 기존 수업 쿠키로 질문을 볼 수 없고 질문 인증만으로는 재원생·조교·학부모 권한이 생기지 않는다.
- `ask_oauth_state`는 요청마다 브라우저에 저장한 난수와 state의 결합 해시, 시작할 때 선택한 화면, 만료 시각만 보관한다. 유효 시간은 10분이고 서버가 일치하는 행을 삭제하면서 화면을 한 번만 반환받는다. 인증 후 질문용 쿠키는 홈페이지 모듈에서 24시간으로 관리한다.
- 학생 홈과 수업 질문 양쪽에서 `/ask?view=mine`과 [무료 자료실](https://chujihye.pages.dev/#resources)로 같은 탭에서 이동한다. 공개 사이트에 학생 ID나 수업 토큰을 넘기지 않는다. 홈페이지 질문과 수업 질문의 목록 및 권한은 독립이다.

## 질문 관리와 자료

- 학생 본인의 수업 질문 상세는 `/course/questions?question={course_activity.id}`다. 활성 수업과 작성자 일치를 검사한다.
- 강사는 `/dashboard/{classId}/weeks/{weekId}?tab=work`, 조교는 `/course/manage?role=assistant&classId={classId}&weekId={weekId}&tab=work`에서 질문 답변으로 이동한다. 현재 관리자용 단일 질문 상세 딥링크는 없다.
- 수업 질문은 `course_activity.kind='question'`이며 `state='confirmed'`일 때 답변 완료다. 답변 본문은 `staff_note`다. 홈페이지의 공개 승인과 관련이 없다.
- 공통 수업 자료는 `course_activity.kind='material'`에 주차와 URL로 연결한다. 해당 자료 전용 비공개 파일 버킷은 없고 원본 다운로드 권한은 외부 저장소 설정에 따른다. 홈페이지 공개 버킷으로 반 자료를 옮기지 않는다.

## 12월 23일 통합 확인

1. 두 브랜치의 미커밋 작업을 확인한다. Share 단독 검증에 사용한 홈페이지 사본은 `src/app/ask/`, `src/app/api/homepage/`, `tests/unit/homepage-{questions,proxy}.test.ts`와 홈페이지 SQL 5개다. 원본은 홈페이지 담당 작업본이다. 합칠 때 최신 홈페이지 버전과 대조하고 이전 운영 질문 API로 덮지 않는다. Share의 카카오 분기와 양쪽 프록시 예외를 유지한다. 미추적 파일 충돌이 있으므로 작업 폴더 전체를 일괄 스테이징하지 않는다.
2. 개발 전용 공개 Q&A 복귀 링크는 `/teacher#questions`다. Share 단독 작업본에는 홍보 페이지가 없으므로 홈페이지 작업본의 /teacher를 포함한 통합본에서 확인한다. 운영 복귀 링크는 Pages다.
3. 기존 홈페이지 SQL 4개 적용 이력과 homepage_question 존재를 확인한다. 중복 적용하지 않는다. 별도 승인 후 개발 DB에 `20261214183000_homepage_ask_session.sql`, `20261214190000_ask_oauth_state.sql` 순서로 적용한다. 운영 DB는 별도다.
4. 카카오 앱에 등록한 리다이렉트 URI와 서버의 COURSE_KAKAO_REDIRECT_URI가 현재 접속 주소의 호스트·포트와 일치하는지 확인한다. 최초 로그인에서 [전화번호 필수 동의 설정](https://developers.kakao.com/docs/ko/kakaologin/prerequisite)이 비수강생을 막지 않는지 실제 계정으로 확인한다. HOMEPAGE_ASK_ENABLED만 켜서 먼저 로그인·조회·계정 전환을 검증한다. HOMEPAGE_ASK_SUBMISSIONS_ENABLED는 접수 전 검수표를 완료할 때까지 꺼 둔다.
5. 모의 카카오 응답과 격리된 PostgreSQL 테스트를 통과했다. 개발 브라우저에서 로그인 비활성 안내와 기존 학생 화면 이동을 확인했다. 실제 카카오 동의·취소, 개발 DB 세션 저장, 비수강생 작성부터 관리자 답변 조회, PC·모바일 계정 전환과 공용 기기 검증은 남아 있다.
6. 질문 로그아웃과 앱 연결 해제는 별개다. 연결 해제 웹훅 인증 및 수업 세션 무효화는 Share, 질문 세션 무효화·공개 중단·파기 정책 처리는 홈페이지 담당이 함께 연결해야 한다. 아직 구현되지 않았다. 수업 원장과 성적을 일괄 삭제하지 않는다.
7. 홈페이지 쪽은 과거 100건 초과 조회, 작성자 철회·삭제, 사진 보관·파기, 고지와 연령 안내를 마무리한다. 전체 인증을 끌 때 GET이 nonce를 제공하지 않아 기존 로그인 사용자가 화면에서 로그아웃할 수 없는 점도 확인한다. 일반 접수 중지는 로그인 기능을 유지하고 접수 플래그만 끄는 방식으로 검증한다.
