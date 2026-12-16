# Share 통합 전 점검 · 2026-12-16

운영 기준 8f64aba1d, Share 기준 d9f17ec52에서 작업한 변경분이다. dual-class-audit.csv는 기능 분리 당시의 파일별 비교 기록이다.

## 통합 주의사항

홈페이지 원본을 기준으로 아래 경로를 병합한다. 같은 경로에서 내용이 다른 파일이며 실제 Git 충돌 여부는 통합 시 확인한다. Share의 반 구분 조건, 게시 범위 검증, 카카오 연결 해제 처리, 예약 작업을 보존한다. 기존 홈페이지 SQL과 이곳의 임시 사본을 중복 적용하지 않는다.

- src/app/ask/ask.module.css
- src/app/ask/page.tsx
- src/app/ask/questions.tsx
- src/proxy.ts
- tests/unit/homepage-proxy.test.ts
- vercel.json
- docs/design/teacher-share-board-api.md
- src/app/api/homepage/board/server.ts
- src/app/ask/privacy/page.tsx
- tests/unit/homepage-ask-ui.test.tsx
- tests/unit/homepage-course-board.test.ts

## 점검 범위

- 내신과 수능 수요일반을 격리된 PostgreSQL에 생성하고 2027년 1월 6일, 13일, 20일, 27일의 시험 및 숙제 총점을 각각 저장했다. 두 반의 값과 이후 주차 불변을 검증 후 롤백한다.
- 주차 라우팅, 숙제지 입력, 재시험, 학부모 공개 범위는 별도 테스트로 점검했다. 이 검사는 실제 카카오 계정이나 4주간의 전체 사용자 동선을 재현하지 않는다.
- 통합 후 운영 전용 고1 수요일반의 기존 공유 링크와 성적표, 새 수능반 로그인, 동일 학생의 두 반 동시 수강과 이전 수강 이력을 다시 확인한다. 실제 발송은 보류한다.
