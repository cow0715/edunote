# 전체 화면 검수 색인

기준 커밋은 45688f5876394bff9c8eb0109f716213d9513cd1이다. 이 문서와 [관리자 기록](./audit-admin.md), [학생·학부모 기록](./audit-learner.md)은 이전 [통합 검토](./ui-integration-review.md) 이후의 추가 검사까지 합친 결과다.

## 범위

- src/app 아래의 page.tsx 62개를 기준으로 삼았다. 53개는 화면 또는 공통 핵심 컴포넌트를 가상 데이터로 렌더링했다. 7개는 리디렉션, 2개는 빈 슬롯이어서 코드를 대조했다. 같은 화면을 공유하는 경로가 있어 53개가 서로 다른 브라우저 세션을 의미하지 않는다.
- 실제 Next.js 서버에서 모든 URL을 직접 방문한 결과는 아니다. 하위 도구, 사용자별 권한, 네트워크, 인증, DB와 서버 액션을 일부 대체했다. 인쇄물은 PDF까지만 확인했다. 외부 서비스 및 실기기 검증은 남아 있다.
- 강사·조교는 업무용 표와 검색의 정보 밀도를 유지한다. 학생·보호자는 읽는 순서, 조작 영역과 피드백을 우선한다. 공개 홈페이지는 독자적인 홍보 디자인을 유지하면서 조작 영역과 모션을 보완했다.

## 추가 관찰과 재검증

- 질문 게시판은 작성 중 내 질문으로 이동하거나 로그아웃을 누르면 의도를 확인한다. 브라우저 새로고침 전 경고를 등록하고, 입력이 없으면 해제한다. 세션이 바뀌면 이전 계정의 내용을 비우는 동작을 유지한다. 실패 후 제목과 본문은 남긴다. 실제 브라우저 뒤로 가기의 모든 경우에 초안을 복구하는 기능은 아니다.
- 체험 화면의 역할 선택에서 아이콘과 문구가 서로 다른 줄에 배치되던 문제를 고쳤다. 좁은 화면에서 가입 링크가 다음 줄로 이동할 수 있다. 가입 설명 시트의 주요 동작은 52px이다.
- 개발 도구에서 긴 가상 이메일이 320px 화면을 205px 넘어서던 문제를 수정했다. class 조회 오류 시 연결 실패와 재조회 버튼이 나타난다. 0개와 미확인 상태를 구분한다. 로컬 키 설정 두 화면은 가상 입력을 사용해 3초 지연 뒤 실패할 때 잠금 해제와 입력 보존을 확인했다.
- 모델 비교 도구에서 실행 기록 삭제를 확인하도록 하고 삭제 실패 시 목록을 유지한다. 메모 저장 실패 시 내용을 보존한다. 로컬 가상 응답으로 확인했다. 모델 호출이나 실제 기록 삭제는 하지 않았다.
- 공개·체험·도구 21개 상태를 320, 375, 430, 768, 1440px에서 라이트 16px과 다크 20px 루트 글자 크기로 렌더링했다. 총 210회에서 빈 본문과 문서 가로 넘침이 없었다. 운영체제 글자 확대와 실제 화면 읽기 기기 검사는 별개다.
- 실제 운영 전 확인할 사항은 카카오 로그인 전환과 복귀, 실기기 키보드 및 사진 입력, 학생별 저장·권한, 실제 수업의 출결과 알림 수신, 물리 인쇄다.

## 경로 대조표

아래는 URL이 아닌 src/app 하위 파일 경로다. 관리자 문서에서 W는 주차 경로를 나타낸다.

| 번호 | 페이지 | 확인 방식 | 확인 지점 |
| --- | --- | --- | --- |
| 1 | `(admin)/analysis/page.tsx` | 화면·컴포넌트 | 관리자 문서의 경로별 검사 조건 참조 |
| 2 | `(admin)/assistants/page.tsx` | 화면·컴포넌트 | 관리자 문서의 경로별 검사 조건 참조 |
| 3 | `(admin)/clinic/page.tsx` | 화면·컴포넌트 | 관리자 문서의 경로별 검사 조건 참조 |
| 4 | `(admin)/concept-tags/page.tsx` | 화면·컴포넌트 | 관리자 문서의 경로별 검사 조건 참조 |
| 5 | `(admin)/dashboard/[classId]/page.tsx` | 화면·컴포넌트 | 관리자 문서의 경로별 검사 조건 참조 |
| 6 | `(admin)/dashboard/[classId]/weeks/[weekId]/answer-sheet/print/page.tsx` | 화면·컴포넌트 | A4 미리보기 및 PDF 출력 |
| 7 | `(admin)/dashboard/[classId]/weeks/[weekId]/grade/page.tsx` | 코드 | 관리자 문서의 이동 목적지 참조 |
| 8 | `(admin)/dashboard/[classId]/weeks/[weekId]/operations/page.tsx` | 코드 | 관리자 문서의 이동 목적지 참조 |
| 9 | `(admin)/dashboard/[classId]/weeks/[weekId]/page.tsx` | 화면·컴포넌트 | 관리자 문서의 경로별 검사 조건 참조 |
| 10 | `(admin)/dashboard/[classId]/weeks/[weekId]/records/page.tsx` | 화면·컴포넌트 | 관리자 문서의 경로별 검사 조건 참조 |
| 11 | `(admin)/dashboard/[classId]/weeks/[weekId]/settings/page.tsx` | 화면·컴포넌트 | 관리자 문서의 경로별 검사 조건 참조 |
| 12 | `(admin)/dashboard/[classId]/weeks/[weekId]/vocab-test/[testId]/grading-print/page.tsx` | 화면·컴포넌트 | A4 미리보기 및 PDF 출력 |
| 13 | `(admin)/dashboard/[classId]/weeks/[weekId]/vocab-test/[testId]/print/page.tsx` | 화면·컴포넌트 | A4 미리보기 및 PDF 출력 |
| 14 | `(admin)/dashboard/[classId]/weeks/[weekId]/vocab-test/clinic-grading-print/page.tsx` | 화면·컴포넌트 | A4 미리보기 및 PDF 출력 |
| 15 | `(admin)/dashboard/[classId]/weeks/[weekId]/vocab-test/clinic-print/page.tsx` | 화면·컴포넌트 | A4 미리보기 및 PDF 출력 |
| 16 | `(admin)/dashboard/page.tsx` | 화면·컴포넌트 | 관리자 문서의 경로별 검사 조건 참조 |
| 17 | `(admin)/enrollment/page.tsx` | 코드 | 관리자 문서의 이동 목적지 참조 |
| 18 | `(admin)/exam-bank/page.tsx` | 화면·컴포넌트 | 관리자 문서의 경로별 검사 조건 참조 |
| 19 | `(admin)/homepage/page.tsx` | 화면·컴포넌트 | 관리자 문서의 경로별 검사 조건 참조 |
| 20 | `(admin)/messages/page.tsx` | 화면·컴포넌트 | 관리자 문서의 경로별 검사 조건 참조 |
| 21 | `(admin)/mock-exams/page.tsx` | 화면·컴포넌트 | 관리자 문서의 경로별 검사 조건 참조 |
| 22 | `(admin)/notifications/page.tsx` | 화면·컴포넌트 | 관리자 문서의 경로별 검사 조건 참조 |
| 23 | `(admin)/pdf-extract/page.tsx` | 화면·컴포넌트 | 관리자 문서의 경로별 검사 조건 참조 |
| 24 | `(admin)/question-center/page.tsx` | 화면·컴포넌트 | 관리자 문서의 경로별 검사 조건 참조 |
| 25 | `(admin)/report-dispatch/page.tsx` | 화면·컴포넌트 | 관리자 문서의 경로별 검사 조건 참조 |
| 26 | `(admin)/settings/costs/page.tsx` | 화면·컴포넌트 | 관리자 문서의 경로별 검사 조건 참조 |
| 27 | `(admin)/settings/page.tsx` | 코드 | 관리자 문서의 이동 목적지 참조 |
| 28 | `(admin)/students/[studentId]/report-cards/[reportId]/page.tsx` | 화면·컴포넌트 | 관리자 문서의 경로별 검사 조건 참조 |
| 29 | `(admin)/students/assistants/page.tsx` | 코드 | 관리자 문서의 이동 목적지 참조 |
| 30 | `(admin)/students/page.tsx` | 화면·컴포넌트 | 관리자 문서의 경로별 검사 조건 참조 |
| 31 | `(admin)/text-compare/page.tsx` | 화면·컴포넌트 | 관리자 문서의 경로별 검사 조건 참조 |
| 32 | `(auth)/login/page.tsx` | 화면·컴포넌트 | 강사 로그인과 카카오 버튼 · 기존 9개 폭 |
| 33 | `ask/mine/page.tsx` | 화면·컴포넌트 | 질문 한 건과 빈 목록, 긴 제목, 분류 및 로그아웃 |
| 34 | `ask/page.tsx` | 화면·컴포넌트 | Questions의 게스트, 접수 중지, 연결 실패와 재조회 |
| 35 | `ask/privacy/page.tsx` | 화면·컴포넌트 | 개인정보 처리 안내 본문, 정책과 문의 링크 |
| 36 | `ask/write/page.tsx` | 화면·컴포넌트 | 제목·내용 입력, 취소, 이동 및 새로고침 경고, 전송 실패 |
| 37 | `course/@study/(.)practice/type/page.tsx` | 화면·컴포넌트 | 연습 화면과 공통 오버레이를 각각 확인 · 실제 가로채기 전환은 제외 |
| 38 | `course/@study/(.)review/[exam]/[seat]/page.tsx` | 화면·컴포넌트 | 복습 본문과 오버레이 · 실제 뒤로 가기는 제외 |
| 39 | `course/@study/[...catchAll]/page.tsx` | 코드 | 빈 슬롯 |
| 40 | `course/@study/page.tsx` | 코드 | 빈 슬롯 |
| 41 | `course/account/page.tsx` | 화면·컴포넌트 | 계정 목록, 앱 설치, 로그인 전후 |
| 42 | `course/assistant-invite/page.tsx` | 코드 | /login으로 이동 |
| 43 | `course/manage/page.tsx` | 화면·컴포넌트 | AssistantAttendance 등 조교 화면 · 기존 9개 폭, 강사 권한별 이동은 코드로 확인 |
| 44 | `course/page.tsx` | 화면·컴포넌트 | 학생 홈과 수업 탭, 로딩과 권한 관련 안내 |
| 45 | `course/practice/type/page.tsx` | 화면·컴포넌트 | 오답 연습, 재도전, 확인 |
| 46 | `course/questions/page.tsx` | 화면·컴포넌트 | 빈 목록, 답변 대기, 완료, 작성과 문제 첨부 |
| 47 | `course/review/[exam]/[seat]/page.tsx` | 화면·컴포넌트 | 해설과 문제 원문, 연습 진입 |
| 48 | `course/task/[kind]/[id]/page.tsx` | 화면·컴포넌트 | 과제·OMR·단어·시험의 시작, 마감, 진행과 결과 상태 |
| 49 | `course/verify/page.tsx` | 화면·컴포넌트 | 휴대전화 인증과 만료, 기능 비활성 |
| 50 | `dev/cost-key/page.tsx` | 화면·컴포넌트 | 로컬 설정 입력과 저장 실패 |
| 51 | `dev/naver-cost-key/page.tsx` | 화면·컴포넌트 | 두 개 필드와 중복 저장 방지, 실패 후 값 유지 |
| 52 | `dev/page.tsx` | 화면·컴포넌트 | DB 연결 오류와 재조회, 모델 비교 기록, OCR 선택 화면 |
| 53 | `guide/page.tsx` | 화면·컴포넌트 | 두 역할의 체험 메뉴, 가입, 수업, 연습, 질문, 자료 |
| 54 | `join/class/page.tsx` | 화면·컴포넌트 | QR 로그인, 등록, 오류와 등원 성공 |
| 55 | `join/page.tsx` | 화면·컴포넌트 | 초대, 동의, 번호 불일치와 복구 |
| 56 | `mock-exam-reports/[token]/page.tsx` | 화면·컴포넌트 | 모의고사 공유 리포트 · 이전 검수 포함 |
| 57 | `page.tsx` | 코드 | /dashboard로 이동 |
| 58 | `report-cards/[token]/page.tsx` | 화면·컴포넌트 | 기간별 성적표 · 이전 검수 포함 |
| 59 | `share/[token]/page.tsx` | 화면·컴포넌트 | 연결, 만료, 번호 불일치와 리포트 탭 |
| 60 | `share/[token]/retake/[weekId]/page.tsx` | 화면·컴포넌트 | 재시험 답안 선택, 입력, 오류와 완료 |
| 61 | `share/page.tsx` | 화면·컴포넌트 | 자녀 선택 및 보호자 계정 확인 |
| 62 | `teacher/page.tsx` | 화면·컴포넌트 | 공개 홈페이지와 시즌 화면 · 샘플 콘텐츠, 발행 및 실제 이미지 제외 |
