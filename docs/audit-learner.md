# 학생·학부모 화면 추가 검수

2026-12-27 통합 작업본에서 학생 화면, 학부모 화면, 연결 및 오류 분기를 확인했다. 화면 상태 구분은 URL 수와 다르다.

## 범위와 결과

- 로컬 Chrome에서 React 컴포넌트와 앱 CSS를 함께 렌더링했다. 학생, 보호자, 시험, 세션, 인증 상태 및 API 응답은 가상 데이터다. 서버 컴포넌트는 필요한 경우 직접 호출했고 Next.js 링크와 라우터는 테스트 대역으로 바꿨다.
- 서로 다른 55개 상태를 밝은 화면 320×700, 390×844 및 어두운 화면 768×1024에서 확인했다. 165회 측정에서 본문이 빈 화면, 문서 가로 넘침, 화면에 표시된 활성 button·a·summary의 높이가 44px 미만인 사례는 각각 0건이었다. 너비, 중첩 스크롤, 모든 명암비에 대한 자동 보증은 포함하지 않는다.
- 입력·이동 10개 흐름도 확인했다. 실제 인증·메시지 전송·출결 입력·답안 저장·채점은 실행하지 않았다.
- 파일명은 로컬 검증 폴더의 `learner2-<상태>.png`가 320px, `-390.png`가 390px, `-768.png`가 선별한 다크 화면이다. 조작 이후 상태는 별도 파일명으로 저장했다. 캡처와 테스트용 HTML은 앱에 포함하지 않았다.

## 경로별 검수

| 경로 | 브라우저에서 확인한 상태 | 확인 범위와 변경 |
| --- | --- | --- |
| `/course` | course-loading, course-retry, course-scope, course-expired, course-invite | 로딩, 로그인 재시도, 권한 오류, 만료 및 잘못된 초대 안내. 로그인 후 수업 홈은 이번 추가 검수에서 분기 코드만 검토했다. |
| `/course/account` | account, login | 미로그인, 로그인 계정과 앱 설치·계정 전환·로그아웃 목록. 상태와 설정 목록의 여백을 정리했다. |
| `/course/verify` | verify, verify-off, verify-expired | 번호 일부 표시, 인증 기능 비활성, 만료. 인증번호 요청 버튼은 52px 파란색으로 구분했다. 이미 받은 번호 입력에서 문자 제거를 확인했다. |
| `/join` 및 연결 복구 | invite, parent, recover-connect, recover-phone, recover-mismatch, recover-invalid, recover-expired | 학생·학부모 초대 및 동의·번호 불일치·링크 오류를 JoinScreen과 JoinRecovery로 확인했다. 직접 로그인 정책에 따른 리디렉션은 코드만 확인했다. |
| `/join/class` | signup-loading, qr, qr-form, qr-error, qr-retry, qr-other, qr-ok | 조회 중, 로그인 전, 신규 등록, 잘못된 QR, 재시도, 다른 반, 등원 성공. 학교 검색도 확인했다. 로딩에 학생 테마를 적용하고 오류 후 로그인 링크를 52px로 키웠다. |
| `/course/questions` | ask, ask-empty, ask-edit, ask-problem | CourseQuestions의 대기·답변 완료, 빈 목록, 질문 작성, 문제 첨부. 실제 작성 및 목록 조회는 제외했다. |
| `/course/task/homework/[id]` | homework | 제출한 과제는 잠기고 새 항목을 체크하면 저장이 활성화된다. TaskScreen과 HomeworkChecklist를 조합했다. |
| `/course/task/omr/[id]` | omr, mock | StudentOmr의 12문항 선택·제출 전 확인·수정, MockRetryFields의 종이 시험 복습. 주요 버튼 및 좁은 화면의 선택지 간격을 조정했다. 촬영과 인식은 제외했다. |
| `/course/task/vocab/[id]` | task-paper, task-pass, task-retry, task-closed, task-preparing | 실제 StudentTaskPage에서 자가채점·통과·재시험 대상·기간 종료·준비 중을 확인했다. 기간 종료에도 주차와 홈 링크가 보인다. 오답 선택 후 확인 버튼 높이는 52px였다. |
| 같은 경로의 시험 유형 | words, online, waiting, failed | WordCards의 이전·다음 및 선택 유지, OnlineTest의 선택형·입력형·제출 전 확인, Waiting의 채점 중·실패. 시험 본문과 선택지 간격, 버튼 및 긴 제목 배치를 보완했다. |
| `/course/review/[exam]/[seat]` | review, overlay | CourseExplanation에서 문제 원문 열기와 연습으로 이동. StudyOverlay 안에서의 상단 메뉴도 확인했다. 중복 배경과 패딩을 줄였다. |
| `/course/practice/type` | practice | CoursePractice의 오답 확인·재도전·정답 확인. 선택지, 결과 및 하단 버튼 대비와 크기를 정리했다. |
| `/share` | share, parent-login, parent-retry, parent-children, parent-mismatch | 링크 안내와 DirectParent의 로그인, 재시도, 자녀 선택, 계정 불일치. 자녀 선택 후 실제 리포트 조회는 제외했다. |
| `/share/[token]` | share-connect, share-expired, share-choose, share-mismatch | 보호자 첫 연결, 만료, 보호자 구분 선택, 번호 불일치. 로그인 이후 리포트 탭은 이번 추가 검수 범위에서 코드만 검토했다. |
| `/share/[token]/retake/[weekId]` | retake, retake-done, retake-error | 입력·선택·가상 제출·결과·완료·오류. 이전·다음 및 종료 버튼을 44px로 키우고 밝은 글자와 선택 상태, 입력 이름을 적용했다. 한글 조합 중 Enter와 키 반복을 건너뛴다. |

## 별도 확인이 필요한 항목

- `/course/@study`의 기본·나머지 경로는 빈 슬롯이다. 두 가로채기 경로는 동일한 복습·연습 페이지에 StudyOverlay를 씌운다. Next.js 실제 라우팅과 뒤로 가기, 저장된 학습 패키지 자료의 개별 조합은 검증하지 않았다.
- `/course/assistant-invite`는 로그인으로 이동하고 `/course/manage`는 관리용 CourseManagement를 렌더링한다. 학생 전용 화면 집계에서 제외했다.
- 실제 카카오 인앱 브라우저, iOS 키보드와 한글 조합, 실기기 카메라 및 설치, 배포 도메인의 세션과 발송 결과는 가상 브라우저 검증으로 판단할 수 없다.
