# 관리자 화면 검수 기록

2026년 12월 27일 기준 `src/app/(admin)`의 페이지 31개를 검토했다. 화면이 있는 26개는 실제 페이지 또는 아래에 명시한 컴포넌트를 로컬 Chrome에서 확인했다. 나머지 5개는 이동만 처리하므로 분기와 목적지를 코드로 검토했다.

## 검사 조건

- 로그인, 권한, 서버 요청, 저장 및 발송을 모의 처리했다. 실제 운영 데이터, 외부 발송, 물리 프린터를 사용하지 않았다. Next.js 서버를 통한 통합 테스트와 구분한다.
- 관리자 레이아웃에 가상 데이터를 넣고 320·390·768·1440px에서 문서와 관리자 본문의 가로 넘침을 검사했다. 아래 화면의 초기 상태에서는 넘침이 없었다. 개별 표와 A4 용지 내부 스크롤은 허용한다. 추가 검사한 23개 화면은 768px에서 다크 테마를 사용했다.
- 캡처는 로컬 검증 폴더에만 저장했다. 아래 표시명이 `Clinic`이면 모바일은 `bo2-Clinic390.png`, PC는 `bo2-Clinic1440.png`이다. 기존 3개 화면은 별도 파일명을 적었다. 캡처는 화면에 들어오는 영역만 포함한다.
- 주차 경로의 `W`는 `/dashboard/[classId]/weeks/[weekId]`이다. 하위 패널을 대체한 화면은 해당 패널의 완성도를 판단하는 근거로 쓰지 않는다.

## 경로별 확인

| 경로 | 캡처 | 확인한 내용과 제한 |
| --- | --- | --- |
| `/dashboard` | bo-after-mobile, bo-after-desktop | 320~1920px 9개 폭, 수업 0·1·50·100개, 긴 이름, 로딩과 오류, 운영·보관 필터, 검색과 초기화, 다크 메뉴 검색. 생성·삭제는 실행하지 않았다. |
| `/dashboard/[classId]` | bo-class390, bo-class1440 | 50인 반에서 6명 우선 표시와 목록 밖 학생 검색. 기간 선택 및 달력 배치. QR·조교·수업 패널과 안내는 대체했다. |
| `W` | Week | 실제 WeekScreen의 경로, 주차 제목, 기록·준비 이동 버튼. 성적 그리드와 CoursePanel은 대체했다. |
| `W/records` | Records, bo2-Manual.png | 실제 출결 관리에서 50명 중 한 명의 출석 버튼을 선택했다. 출석 1명, 미기록 49명과 기본 꺼짐인 학부모 등원 알림 스위치, 미저장 표시를 확인했다. 저장·발송은 실행하지 않았다. |
| `W/settings` | Settings | 준비 화면의 기본 탭, 주차 입력 영역, 이동 버튼. 업로드·문항·단어·숙제 하위 도구는 대체했다. |
| `/students` | bo-students390, bo-students1440 | 가상 학생 50명의 명부, 검색 결과, 모바일 헤더. 등록·초대·보고서 대화상자는 대체했다. |
| `/students/[studentId]/report-cards/[reportId]` | Report | 실제 월간 성적표 미리보기, 임시 저장 상태와 도구 모음 줄바꿈. 발급과 문자 전송은 제외했다. |
| `/analysis` | Analysis | 수업 및 학생 현황 기본 뷰. 성적 이력 없이 배치 검사. |
| `/assistants` | Assistants | AssistantDirectory의 제목, 계정 목록, 담당 반, 발급 버튼. 실제 계정은 만들지 않았다. |
| `/clinic` | Clinic | 보충수업 요일 설정과 학생 검색, 비활성 요일 상태의 초기 배치. 날짜 이동과 저장은 제외했다. |
| `/concept-tags` | Concept | 수능 영역 1개와 유형 1개의 기본 목록, 검색과 추가 진입점. |
| `/exam-bank` | Bank | 헤더, 탭 및 등록 진입점. 시험 목록·문항 검색·단어장·등록 패널은 대체했다. |
| `/homepage` | Site | 홈페이지 Editor의 게시판 관리 초기 화면. 샘플 문서를 사용했고 인증·파일 저장·배포는 제외했다. |
| `/messages` | Messages | 빈 문자 내역과 검색. 발송 대화상자와 보충수업 발송 패널은 대체했다. |
| `/mock-exams` | Mock | 시험 없는 상태의 학년 선택, 시험 생성 입력 폼. OCR·채점은 제외했다. |
| `/notifications` | Notice | NoticeCenter의 기본 설정, 자동 발송 상태와 안내. 예약·검수·연락처 하위 패널은 대체했다. |
| `/pdf-extract` | Pdf | 파일 선택 전 화면과 추출 동작의 배치. 실제 PDF 처리는 제외했다. |
| `/question-center` | Question | QuestionCenter에서 수업 질문 0건, 분류·검색. 홈페이지 문의는 비활성화했다. |
| `/report-dispatch` | Dispatch | 월별 발송 조건, 수신자 선택 표시, 재전송 설정, 문자 문구, 검수 전 상태. 대상 생성·전송은 제외했다. |
| `/settings/costs` | Cost | CostDashboard의 기간·환경 필터 및 사용량 미조회 상태. 실제 업체 비용 조회는 제외했다. |
| `/text-compare` | Text | 비교 전 파일 선택과 입력 탭. 실제 분석은 제외했다. |

## 인쇄 5종

화면 상단 동작을 A4 미리보기 밖에 두고, 키보드로 용지 영역에 진입할 수 있게 했다. 인쇄 시 영역의 스크롤 제한을 풀고 단어 시험지에서는 용지 여백에 본문 너비가 중복으로 더해지지 않도록 했다. 4개 화면 폭에서 인쇄 버튼의 시작 위치가 화면 안에 있음을 확인했다. 1440px에서 Chrome의 CSS 용지 규격으로 PDF를 생성했다. 아래 장수는 가상 문항 기준이다.

| 경로 | 캡처·PDF 표시명 | 입력 및 결과 |
| --- | --- | --- |
| `W/answer-sheet/print` | Answer | 진단평가 25문항, 2쪽 |
| `W/vocab-test/[testId]/print` | Print | 단어 시험지 35문항, 1쪽 |
| `W/vocab-test/[testId]/grading-print` | Grade | 단어 정답지 35문항, 1쪽 |
| `W/vocab-test/clinic-print` | ClinicPrint | 보충 시험지 임시 데이터 35문항, 1쪽 |
| `W/vocab-test/clinic-grading-print` | ClinicGrade | 보충 정답지 임시 데이터 35문항, 1쪽 |

## 이동 전용 경로

| 경로 | 코드로 확인한 목적지 |
| --- | --- |
| `W/grade` | 주차 홈 |
| `W/operations` | account는 반의 계정 패널, mock·vocab은 해당 주차 탭, 기타는 work 탭 |
| `/enrollment` | 학생 관리의 accounts 보기. 선택한 classId 전달 |
| `/students/assistants` | 조교 관리. 선택한 classId 전달 |
| `/settings` | 수업 목록 |
