# 추지혜영어 URL 전환 및 홈페이지 인수인계

개발 브랜치 기준. 사용자 승인 전 운영 적용과 실제 발송은 보류한다.

## 화면과 복귀

- chujihye.com — / 는 홈페이지 /teacher 로 내부 연결. /ask/write 와 /ask/mine 은 각각 글쓰기와 내 질문으로 복귀한다.
- student.chujihye.com — /, /lessons, /exams, /analysis, /review, /vocabulary, /questions, /account. 허용된 화면만 returnTo로 받는다.
- parent.chujihye.com — /, /weekly, /analysis, /attendance. 첫 로그인 시 명부와 보호자 계정을 연결한다. 로그인 후 연결된 자녀만 조회한다.
- admin.chujihye.com — / 에서 대시보드로 연결한다. 강사는 기존 로그인, 카카오 조교는 /course/manage?role=assistant 로 복귀한다.

각 사이트의 /login 은 진입 화면이다. 카카오 인증 시작은 GET /api/auth/kakao/login, 종료는 POST /api/auth/logout 이며 역할별 세션을 구분한다. 서로 다른 호스트의 로그인 쿠키가 공유된다고 가정하지 않는다.

## 홈페이지 세션 전달문

홈페이지 최신 작업본을 원본으로 유지하고 Share의 임시 사본을 통째로 덮어쓰지 마세요. 아래 변경만 병합해 주세요.

1. 공식 사이트의 질문하기와 내 질문은 /ask/write, /ask/mine 으로 연결하고 기존 /ask?view=write 및 /ask?view=mine 도 유지해 주세요. 로그인 시작은 같은 호스트의 /api/auth/kakao/login?intent=ask&view=write 또는 view=mine 입니다. 공개 이동과 복귀는 chujihye.com을 사용하며 같은 도메인의 /api/auth/course/callback은 이미 등록된 경로의 호환용으로 유지해 주세요.
2. src/app/ask/page.tsx 및 questions.tsx 의 canonical 분기를 참고해 탭, 취소 후 재시도, 등록 후 내 질문 이동을 맞춰 주세요. 질문 전용 세션과 로그아웃 nonce 검증을 유지하고 전화번호와 수강 등록을 요구하지 마세요. 내 수업은 학생 사이트로 연결해 주세요.
3. src/proxy.ts 의 / → /teacher 연결을 실제 홈페이지 진입점과 대조해 주세요. 별도 호스팅이면 공식 도메인에서 /ask 및 관련 API와 콜백까지 같은 호스트로 처리해야 합니다. src/app/api/homepage/ask-session.ts 의 개발 호스트 판별과 기존 인증 검사를 함께 유지해 주세요.
4. 통합 후 비수강생으로 글쓰기와 내 질문 각각 로그인, 취소, 재시도, 새로고침, 로그아웃을 확인하고 기존 주소와 학생·학부모 세션에 영향이 없는지 확인해 주세요.

## 전환 순서

1. 개발 서버에서 edunote.localhost 및 student., parent., admin. 접두사를 같은 포트로 확인한다. 실제 카카오 검증은 해당 앱의 키와 등록된 콜백, 질문 기능 설정이 필요하다.
2. 도메인 구매와 소유 확인, DNS 및 HTTPS 검증 후 EDUNOTE_DOMAIN=chujihye.com 을 설정한다. 동일 카카오 앱의 설정을 대조하고 다음 주소를 등록한다. 개발 OAuth가 필요하면 별도의 로컬 설정을 사용한다.

- https://chujihye.com/api/auth/kakao/callback
- https://student.chujihye.com/api/auth/kakao/callback
- https://parent.chujihye.com/api/auth/kakao/callback
- https://admin.chujihye.com/api/auth/kakao/callback

3. 공개 링크와 인증 시작·복귀에는 chujihye.com, student.chujihye.com, parent.chujihye.com, admin.chujihye.com을 사용한다. 같은 호스트에서 /api/auth/course/callback도 처리한다.
4. 비로그인 상태에서 도메인별 진입을 확인하고, 실제 계정으로 로그인·첫 연결·자녀 전환·역할 차단을 검증한다. 실발송과 운영 전환은 별도로 진행한다.
